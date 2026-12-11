import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../core/theme.dart';

class LoginScreen extends StatefulWidget {
  final ApiClient apiClient;
  final VoidCallback onLoginSuccess;

  const LoginScreen({super.key, required this.apiClient, required this.onLoginSuccess});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _idCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  bool _loading = false;
  String? _error;

  Future<void> _submit() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await widget.apiClient.dio.post('/auth/login', data: {
        'identifier': _idCtrl.text.trim(),
        'password': _passCtrl.text,
        'deviceInfo': 'flutter-mobile',
      });
      await widget.apiClient.saveTokens(
        res.data['accessToken'] as String,
        res.data['refreshToken'] as String,
      );
      widget.onLoginSuccess();
    } catch (e) {
      setState(() => _error = 'Invalid credentials or server unreachable.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: ViazTheme.primaryOrange,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    alignment: Alignment.center,
                    child: const Text('VT', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 18)),
                  ),
                  const SizedBox(width: 12),
                  const Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Viaz Tyres Limited', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: ViazTheme.charcoal)),
                      Text('Field Marketing App', style: TextStyle(fontSize: 12, color: ViazTheme.secondaryText)),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 32),
              TextField(
                controller: _idCtrl,
                decoration: const InputDecoration(labelText: 'Email or Phone'),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _passCtrl,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Password'),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: const TextStyle(color: ViazTheme.danger, fontSize: 12)),
              ],
              const SizedBox(height: 20),
              ElevatedButton(
                onPressed: _loading ? null : _submit,
                child: Text(_loading ? 'Signing in...' : 'Sign In'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class PermissionExplainerScreen extends StatelessWidget {
  final VoidCallback onContinue;
  const PermissionExplainerScreen({super.key, required this.onContinue});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Permissions & Privacy')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Why Viaz Field App requests permissions', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            const SizedBox(height: 16),
            _item(Icons.location_on, 'Location (Duty Window Only)', 'Used only after Check-In and within work hours (09:00–19:30 IST). Tracking stops immediately upon Check-Out.'),
            _item(Icons.camera_alt, 'Camera', 'Used only when you attach optional check-in selfies, visit photos, or payment proof.'),
            _item(Icons.notifications, 'Notifications', 'Used for tour assignments, order/collection decisions, and follow-up reminders.'),
            const Spacer(),
            ElevatedButton(onPressed: onContinue, child: const Text('I Understand & Continue')),
          ],
        ),
      ),
    );
  }

  Widget _item(IconData icon, String title, String body) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          CircleAvatar(backgroundColor: ViazTheme.primaryOrange.withOpacity(0.12), child: Icon(icon, color: ViazTheme.primaryOrange)),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text(body, style: const TextStyle(fontSize: 12, color: ViazTheme.secondaryText)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
