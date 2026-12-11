import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/api_client.dart';
import '../core/theme.dart';

class TodaysTourScreen extends StatelessWidget {
  final ApiClient apiClient;
  final void Function(String dealerId, String? planItemId, String dealerName) onStartVisit;

  const TodaysTourScreen({super.key, required this.apiClient, required this.onStartVisit});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text("Today's Tour")),
      body: FutureBuilder(
        future: apiClient.dio.get('/tour-plans'),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) return const Center(child: CircularProgressIndicator());
          final plans = (snap.data?.data['data'] as List?) ?? [];
          if (plans.isEmpty) return const Center(child: Text('No tour plan assigned.'));
          final items = (plans.first['items'] as List?) ?? [];
          return ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: items.length,
            itemBuilder: (context, idx) {
              final it = items[idx] as Map<String, dynamic>;
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: ListTile(
                  title: Text('#${it['sequence_no']} ${it['dealer_name']}'),
                  subtitle: Text('${it['city']} • ${it['purpose']} (${it['status']})'),
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      IconButton(
                        icon: const Icon(Icons.navigation, color: ViazTheme.primaryOrange),
                        onPressed: () {
                          final lat = it['latitude'];
                          final lng = it['longitude'];
                          if (lat != null && lng != null) {
                            launchUrl(Uri.parse('https://www.google.com/maps/dir/?api=1&destination=$lat,$lng'));
                          }
                        },
                      ),
                      TextButton(
                        onPressed: () => onStartVisit(it['dealer_id'] as String, it['id'] as String, it['dealer_name'] as String),
                        child: const Text('Visit'),
                      ),
                    ],
                  ),
                ),
              );
            },
          );
        },
      ),
    );
  }
}

class DealerSearchDetailScreen extends StatefulWidget {
  final ApiClient apiClient;
  final VoidCallback onAddProspect;
  const DealerSearchDetailScreen({super.key, required this.apiClient, required this.onAddProspect});

  @override
  State<DealerSearchDetailScreen> createState() => _DealerSearchDetailScreenState();
}

class _DealerSearchDetailScreenState extends State<DealerSearchDetailScreen> {
  String _search = '';

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  decoration: const InputDecoration(hintText: 'Search authorized dealers...', prefixIcon: Icon(Icons.search)),
                  onChanged: (v) => setState(() => _search = v),
                ),
              ),
              const SizedBox(width: 8),
              IconButton(
                onPressed: widget.onAddProspect,
                icon: const Icon(Icons.person_add, color: ViazTheme.primaryOrange),
                tooltip: 'New Prospect',
              ),
            ],
          ),
        ),
        Expanded(
          child: FutureBuilder(
            future: widget.apiClient.dio.get('/dealers', queryParameters: {if (_search.isNotEmpty) 'search': _search}),
            builder: (context, snap) {
              if (snap.connectionState == ConnectionState.waiting) return const Center(child: CircularProgressIndicator());
              final dealers = (snap.data?.data['data'] as List?) ?? [];
              return ListView.builder(
                itemCount: dealers.length,
                itemBuilder: (context, idx) {
                  final d = dealers[idx] as Map<String, dynamic>;
                  return ListTile(
                    title: Text(d['business_name'] as String),
                    subtitle: Text('${d['city']} • ${d['phone']} • ${d['status']}'),
                    trailing: Text('₹${d['manual_balance']}'),
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }
}

class VisitFormScreen extends StatefulWidget {
  final ApiClient apiClient;
  final String dealerId;
  final String? planItemId;
  final String dealerName;

  const VisitFormScreen({
    super.key,
    required this.apiClient,
    required this.dealerId,
    this.planItemId,
    required this.dealerName,
  });

  @override
  State<VisitFormScreen> createState() => _VisitFormScreenState();
}

class _VisitFormScreenState extends State<VisitFormScreen> {
  String _outcome = 'productive';
  final _notesCtrl = TextEditingController();
  bool _submitting = false;

  Future<void> _submit() async {
    setState(() => _submitting = true);
    try {
      final checkIn = await widget.apiClient.dio.post('/visits/check-in', data: {
        'dealer_id': widget.dealerId,
        'tour_plan_item_id': widget.planItemId,
        'is_planned': widget.planItemId != null,
        'purpose': 'Field dealer visit',
      });
      final visitId = checkIn.data['data']['id'] as String;
      await widget.apiClient.dio.post('/visits/$visitId/submit', data: {
        'outcome': _outcome,
        'notes': _notesCtrl.text.trim(),
      });
      if (mounted) Navigator.pop(context);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('Visit: ${widget.dealerName}')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          children: [
            DropdownButtonFormField<String>(
              value: _outcome,
              decoration: const InputDecoration(labelText: 'Visit Outcome'),
              items: const [
                DropdownMenuItem(value: 'productive', child: Text('Productive')),
                DropdownMenuItem(value: 'order_taken', child: Text('Order Taken')),
                DropdownMenuItem(value: 'collection_done', child: Text('Collection Done')),
                DropdownMenuItem(value: 'follow_up_needed', child: Text('Follow-up Needed')),
                DropdownMenuItem(value: 'no_order', child: Text('No Order')),
              ],
              onChanged: (v) => setState(() => _outcome = v ?? 'productive'),
            ),
            const SizedBox(height: 14),
            TextField(controller: _notesCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Visit Notes')),
            const SizedBox(height: 20),
            ElevatedButton(onPressed: _submitting ? null : _submit, child: Text(_submitting ? 'Submitting...' : 'Submit Visit')),
          ],
        ),
      ),
    );
  }
}

class NewProspectScreen extends StatefulWidget {
  final ApiClient apiClient;
  const NewProspectScreen({super.key, required this.apiClient});

  @override
  State<NewProspectScreen> createState() => _NewProspectScreenState();
}

class _NewProspectScreenState extends State<NewProspectScreen> {
  final _nameCtrl = TextEditingController();
  final _contactCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _cityCtrl = TextEditingController();
  final _addrCtrl = TextEditingController();

  Future<void> _save() async {
    await widget.apiClient.dio.post('/dealers', data: {
      'business_name': _nameCtrl.text.trim(),
      'dealer_type': 'prospect',
      'contact_name': _contactCtrl.text.trim(),
      'phone': _phoneCtrl.text.trim(),
      'city': _cityCtrl.text.trim(),
      'address_line': _addrCtrl.text.trim(),
    });
    if (mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('New Dealer Prospect')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextField(controller: _nameCtrl, decoration: const InputDecoration(labelText: 'Business Name')),
          const SizedBox(height: 12),
          TextField(controller: _contactCtrl, decoration: const InputDecoration(labelText: 'Contact Person')),
          const SizedBox(height: 12),
          TextField(controller: _phoneCtrl, decoration: const InputDecoration(labelText: 'Phone')),
          const SizedBox(height: 12),
          TextField(controller: _cityCtrl, decoration: const InputDecoration(labelText: 'City')),
          const SizedBox(height: 12),
          TextField(controller: _addrCtrl, decoration: const InputDecoration(labelText: 'Address')),
          const SizedBox(height: 20),
          ElevatedButton(onPressed: _save, child: const Text('Submit Prospect')),
        ],
      ),
    );
  }
}
