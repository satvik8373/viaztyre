import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';
import '../core/api_client.dart';
import '../core/offline_queue.dart';

class OrderEntryScreen extends StatefulWidget {
  final ApiClient apiClient;
  final OfflineQueueService offlineQueue;
  const OrderEntryScreen({super.key, required this.apiClient, required this.offlineQueue});

  @override
  State<OrderEntryScreen> createState() => _OrderEntryScreenState();
}

class _OrderEntryScreenState extends State<OrderEntryScreen> {
  String? _dealerId;
  String? _productId;
  final _qtyCtrl = TextEditingController(text: '10');
  List<dynamic> _dealers = [];
  List<dynamic> _products = [];

  @override
  void initState() {
    super.initState();
    _loadMasters();
  }

  Future<void> _loadMasters() async {
    try {
      final dRes = await widget.apiClient.dio.get('/dealers?status=active');
      final pRes = await widget.apiClient.dio.get('/products?activeOnly=true');
      if (mounted) {
        setState(() {
          _dealers = dRes.data['data'] as List;
          _products = pRes.data['data'] as List;
        });
      }
    } catch (_) {}
  }

  Future<void> _submitOrder() async {
    if (_dealerId == null || _productId == null) return;
    final payload = {
      'dealer_id': _dealerId,
      'device_recorded_at': DateTime.now().toUtc().toIso8601String(),
      'items': [
        {'product_id': _productId, 'quantity': int.tryParse(_qtyCtrl.text) ?? 1}
      ],
    };
    try {
      await widget.apiClient.dio.post(
        '/orders',
        data: payload,
        options: Options(headers: {'Idempotency-Key': const Uuid().v4()}),
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Order submitted!')));
        Navigator.pop(context);
      }
    } catch (_) {
      await widget.offlineQueue.enqueue('/orders', payload);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Offline: Order queued for sync.')));
        Navigator.pop(context);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('New Sales Order')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            DropdownButtonFormField<String>(
              value: _dealerId,
              decoration: const InputDecoration(labelText: 'Dealer'),
              items: _dealers.map((d) => DropdownMenuItem(value: d['id'] as String, child: Text(d['business_name'] as String))).toList(),
              onChanged: (v) => setState(() => _dealerId = v),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              value: _productId,
              decoration: const InputDecoration(labelText: 'Product / Tyre Size'),
              items: _products.map((p) => DropdownMenuItem(value: p['id'] as String, child: Text('${p['name']} (${p['tyre_size']})'))).toList(),
              onChanged: (v) => setState(() => _productId = v),
            ),
            const SizedBox(height: 12),
            TextField(controller: _qtyCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Quantity')),
            const SizedBox(height: 20),
            ElevatedButton(onPressed: _submitOrder, child: const Text('Submit Order')),
          ],
        ),
      ),
    );
  }
}

class PaymentCollectionScreen extends StatefulWidget {
  final ApiClient apiClient;
  final OfflineQueueService offlineQueue;
  const PaymentCollectionScreen({super.key, required this.apiClient, required this.offlineQueue});

  @override
  State<PaymentCollectionScreen> createState() => _PaymentCollectionScreenState();
}

class _PaymentCollectionScreenState extends State<PaymentCollectionScreen> {
  String? _dealerId;
  String _mode = 'upi';
  final _amtCtrl = TextEditingController();
  final _refCtrl = TextEditingController();
  List<dynamic> _dealers = [];

  @override
  void initState() {
    super.initState();
    widget.apiClient.dio.get('/dealers?status=active').then((res) {
      if (mounted) setState(() => _dealers = res.data['data'] as List);
    }).catchError((_) {});
  }

  Future<void> _submit() async {
    if (_dealerId == null) return;
    final payload = {
      'dealer_id': _dealerId,
      'amount': double.tryParse(_amtCtrl.text) ?? 0,
      'payment_mode': _mode,
      'reference_no': _refCtrl.text.trim(),
      'device_recorded_at': DateTime.now().toUtc().toIso8601String(),
    };
    try {
      await widget.apiClient.dio.post(
        '/collections',
        data: payload,
        options: Options(headers: {'Idempotency-Key': const Uuid().v4()}),
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Collection submitted (Pending Verification).')));
        Navigator.pop(context);
      }
    } catch (_) {
      await widget.offlineQueue.enqueue('/collections', payload);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Offline: Collection queued for sync.')));
        Navigator.pop(context);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Payment Collection')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            DropdownButtonFormField<String>(
              value: _dealerId,
              decoration: const InputDecoration(labelText: 'Dealer'),
              items: _dealers.map((d) => DropdownMenuItem(value: d['id'] as String, child: Text(d['business_name'] as String))).toList(),
              onChanged: (v) => setState(() => _dealerId = v),
            ),
            const SizedBox(height: 12),
            TextField(controller: _amtCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Amount (₹)')),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              value: _mode,
              decoration: const InputDecoration(labelText: 'Payment Mode'),
              items: const [
                DropdownMenuItem(value: 'upi', child: Text('UPI')),
                DropdownMenuItem(value: 'neft_rtgs', child: Text('NEFT / RTGS')),
                DropdownMenuItem(value: 'cheque', child: Text('Cheque')),
                DropdownMenuItem(value: 'cash', child: Text('Cash')),
              ],
              onChanged: (v) => setState(() => _mode = v ?? 'upi'),
            ),
            const SizedBox(height: 12),
            TextField(controller: _refCtrl, decoration: const InputDecoration(labelText: 'UTR / Cheque / Reference #')),
            const SizedBox(height: 20),
            ElevatedButton(onPressed: _submit, child: const Text('Submit Collection')),
          ],
        ),
      ),
    );
  }
}

class FollowupsScreen extends StatelessWidget {
  final ApiClient apiClient;
  const FollowupsScreen({super.key, required this.apiClient});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Follow-ups')),
      body: FutureBuilder(
        future: apiClient.dio.get('/followups?status=open'),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) return const Center(child: CircularProgressIndicator());
          final items = (snap.data?.data['data'] as List?) ?? [];
          if (items.isEmpty) return const Center(child: Text('No open follow-ups.'));
          return ListView.builder(
            itemCount: items.length,
            itemBuilder: (context, idx) {
              final f = items[idx] as Map<String, dynamic>;
              return ListTile(
                title: Text(f['subject'] as String),
                subtitle: Text('${f['dealer_name']} • Due: ${f['due_at']}'),
                trailing: TextButton(
                  onPressed: () async {
                    await apiClient.dio.post('/followups/${f['id']}/complete', data: {});
                    if (context.mounted) Navigator.pop(context);
                  },
                  child: const Text('Done'),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
