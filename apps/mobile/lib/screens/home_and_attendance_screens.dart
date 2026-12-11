import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import '../core/api_client.dart';
import '../core/offline_queue.dart';
import '../core/theme.dart';

class HomeScreen extends StatefulWidget {
  final ApiClient apiClient;
  final OfflineQueueService offlineQueue;
  final VoidCallback onNavigateAttendance;
  final VoidCallback onNavigateTour;
  final VoidCallback onNavigateOrder;
  final VoidCallback onNavigateCollection;
  final VoidCallback onNavigateFollowups;
  final VoidCallback onNavigateSummary;

  const HomeScreen({
    super.key,
    required this.apiClient,
    required this.offlineQueue,
    required this.onNavigateAttendance,
    required this.onNavigateTour,
    required this.onNavigateOrder,
    required this.onNavigateCollection,
    required this.onNavigateFollowups,
    required this.onNavigateSummary,
  });

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  Map<String, dynamic>? _attendance;
  int _pendingSync = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final q = await widget.offlineQueue.getQueue();
    try {
      final res = await widget.apiClient.dio.get('/attendance/today');
      if (mounted) {
        setState(() {
          _attendance = res.data['data'] as Map<String, dynamic>?;
          _pendingSync = q.length;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _pendingSync = q.length);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isCheckedIn = _attendance?['status'] == 'checked_in';
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: ViazTheme.surface,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: ViazTheme.border),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(isCheckedIn ? 'On Duty (Tracking Active)' : 'Off Duty', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                    const SizedBox(height: 4),
                    Text('Pending offline sync: $_pendingSync', style: const TextStyle(fontSize: 12, color: ViazTheme.secondaryText)),
                  ],
                ),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: isCheckedIn ? ViazTheme.charcoal : ViazTheme.primaryOrange),
                  onPressed: widget.onNavigateAttendance,
                  child: Text(isCheckedIn ? 'Check Out' : 'Check In'),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: 1.4,
            children: [
              _quickCard(Icons.route, "Today's Tour", widget.onNavigateTour),
              _quickCard(Icons.shopping_cart, 'New Order', widget.onNavigateOrder),
              _quickCard(Icons.currency_rupee, 'Collection', widget.onNavigateCollection),
              _quickCard(Icons.notifications_active, 'Follow-ups', widget.onNavigateFollowups),
              _quickCard(Icons.summarize, 'Daily Summary', widget.onNavigateSummary),
            ],
          ),
        ],
      ),
    );
  }

  Widget _quickCard(IconData icon, String title, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: ViazTheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: ViazTheme.border),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: ViazTheme.primaryOrange, size: 28),
            const SizedBox(height: 8),
            Text(title, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
          ],
        ),
      ),
    );
  }
}

class AttendanceScreen extends StatefulWidget {
  final ApiClient apiClient;
  const AttendanceScreen({super.key, required this.apiClient});

  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  final _reasonCtrl = TextEditingController();
  bool _loading = false;
  String? _statusMsg;

  Future<void> _submit(bool isCheckIn) async {
    setState(() {
      _loading = true;
      _statusMsg = null;
    });
    double? lat;
    double? lng;
    double? acc;
    try {
      final pos = await Geolocator.getCurrentPosition(desiredAccuracy: LocationAccuracy.high);
      lat = pos.latitude;
      lng = pos.longitude;
      acc = pos.accuracy;
    } catch (_) {
      // Do not fabricate coordinates; allow exception reason
    }

    try {
      await widget.apiClient.dio.post(
        isCheckIn ? '/attendance/check-in' : '/attendance/check-out',
        data: {
          'latitude': lat,
          'longitude': lng,
          'accuracy_m': acc,
          'device_recorded_at': DateTime.now().toUtc().toIso8601String(),
          if (lat == null && _reasonCtrl.text.trim().isNotEmpty) 'gps_exception_reason': _reasonCtrl.text.trim(),
        },
      );
      setState(() => _statusMsg = isCheckIn ? 'Checked in successfully.' : 'Checked out. Location tracking stopped.');
    } catch (e) {
      setState(() => _statusMsg = 'Action failed. If GPS is unavailable, enter an exception reason.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Attendance Check-In / Out')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          children: [
            TextField(
              controller: _reasonCtrl,
              decoration: const InputDecoration(
                labelText: 'GPS Exception Reason (only if GPS unavailable)',
              ),
            ),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: _loading ? null : () => _submit(true),
              child: const Text('Check In (Start Duty)'),
            ),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: _loading ? null : () => _submit(false),
              style: OutlinedButton.styleFrom(minimumSize: const Size(double.infinity, 48)),
              child: const Text('Check Out (Stop Tracking Immediately)'),
            ),
            if (_statusMsg != null) ...[
              const SizedBox(height: 16),
              Text(_statusMsg!, style: const TextStyle(fontWeight: FontWeight.w500)),
            ],
          ],
        ),
      ),
    );
  }
}

class DailySummaryScreen extends StatelessWidget {
  final ApiClient apiClient;
  const DailySummaryScreen({super.key, required this.apiClient});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Daily Summary')),
      body: FutureBuilder(
        future: apiClient.dio.get('/reports/daily'),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          final rows = (snap.data?.data['data'] as List?) ?? [];
          if (rows.isEmpty) return const Center(child: Text('No summary data for today.'));
          final r = rows.first as Map<String, dynamic>;
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              ListTile(title: const Text('Attendance Status'), trailing: Text('${r['attendance_status']}')),
              ListTile(title: const Text('Visits (Productive / Total)'), trailing: Text('${r['visits_productive']} / ${r['visits_total']}')),
              ListTile(title: const Text('Orders Count'), trailing: Text('${r['orders_count']}')),
              ListTile(title: const Text('Approved Order Value'), trailing: Text('₹${r['orders_approved_value']}')),
              ListTile(title: const Text('Verified Collections'), trailing: Text('₹${r['collections_verified']}')),
              ListTile(title: const Text('Pending Collections'), trailing: Text('₹${r['collections_pending']}')),
            ],
          );
        },
      ),
    );
  }
}

class ProfileSettingsScreen extends StatelessWidget {
  final ApiClient apiClient;
  final OfflineQueueService offlineQueue;
  final VoidCallback onLogout;

  const ProfileSettingsScreen({
    super.key,
    required this.apiClient,
    required this.offlineQueue,
    required this.onLogout,
  });

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const ListTile(
          leading: Icon(Icons.privacy_tip_outlined, color: ViazTheme.primaryOrange),
          title: Text('Location Privacy Notice'),
          subtitle: Text('GPS is collected only during duty hours after check-in and stops immediately on check-out.'),
        ),
        const Divider(),
        ListTile(
          leading: const Icon(Icons.sync, color: ViazTheme.primaryOrange),
          title: const Text('Retry Offline Sync Queue'),
          onTap: () async {
            final count = await offlineQueue.flushQueue();
            if (context.mounted) {
              ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Synced $count queued items.')));
            }
          },
        ),
        ListTile(
          leading: const Icon(Icons.logout, color: ViazTheme.danger),
          title: const Text('Logout'),
          onTap: () async {
            await apiClient.clearTokens();
            onLogout();
          },
        ),
      ],
    );
  }
}
