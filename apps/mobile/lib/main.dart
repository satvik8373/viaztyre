import 'package:flutter/material.dart';
import 'core/api_client.dart';
import 'core/offline_queue.dart';
import 'core/theme.dart';
import 'screens/auth_screens.dart';
import 'screens/home_and_attendance_screens.dart';
import 'screens/tour_and_dealer_screens.dart';
import 'screens/commercial_screens.dart';

void main() {
  runApp(const ViazFieldApp());
}

class ViazFieldApp extends StatefulWidget {
  const ViazFieldApp({super.key});

  @override
  State<ViazFieldApp> createState() => _ViazFieldAppState();
}

class _ViazFieldAppState extends State<ViazFieldApp> {
  final ApiClient _apiClient = ApiClient();
  late final OfflineQueueService _offlineQueue = OfflineQueueService(_apiClient);
  bool _loggedIn = false;
  bool _explained = false;
  int _tabIndex = 0;

  @override
  void initState() {
    super.initState();
    _apiClient.getAccessToken().then((t) {
      if (mounted && t != null) setState(() => _loggedIn = true);
    });
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Viaz Tyres Field App',
      theme: ViazTheme.light,
      debugShowCheckedModeBanner: false,
      home: !_loggedIn
          ? LoginScreen(
              apiClient: _apiClient,
              onLoginSuccess: () => setState(() => _loggedIn = true),
            )
          : !_explained
              ? PermissionExplainerScreen(onContinue: () => setState(() => _explained = true))
              : Builder(
                  builder: (ctx) => Scaffold(
                    appBar: AppBar(title: const Text('Viaz Field ERP')),
                    body: IndexedStack(
                      index: _tabIndex,
                      children: [
                        HomeScreen(
                          apiClient: _apiClient,
                          offlineQueue: _offlineQueue,
                          onNavigateAttendance: () => Navigator.push(ctx, MaterialPageRoute(builder: (_) => AttendanceScreen(apiClient: _apiClient))),
                          onNavigateTour: () => setState(() => _tabIndex = 1),
                          onNavigateOrder: () => Navigator.push(ctx, MaterialPageRoute(builder: (_) => OrderEntryScreen(apiClient: _apiClient, offlineQueue: _offlineQueue))),
                          onNavigateCollection: () => Navigator.push(ctx, MaterialPageRoute(builder: (_) => PaymentCollectionScreen(apiClient: _apiClient, offlineQueue: _offlineQueue))),
                          onNavigateFollowups: () => Navigator.push(ctx, MaterialPageRoute(builder: (_) => FollowupsScreen(apiClient: _apiClient))),
                          onNavigateSummary: () => Navigator.push(ctx, MaterialPageRoute(builder: (_) => DailySummaryScreen(apiClient: _apiClient))),
                        ),
                        TodaysTourScreen(
                          apiClient: _apiClient,
                          onStartVisit: (dealerId, planItemId, dealerName) => Navigator.push(
                            ctx,
                            MaterialPageRoute(
                              builder: (_) => VisitFormScreen(
                                apiClient: _apiClient,
                                dealerId: dealerId,
                                planItemId: planItemId,
                                dealerName: dealerName,
                              ),
                            ),
                          ),
                        ),
                        DealerSearchDetailScreen(
                          apiClient: _apiClient,
                          onAddProspect: () => Navigator.push(ctx, MaterialPageRoute(builder: (_) => NewProspectScreen(apiClient: _apiClient))),
                        ),
                        ProfileSettingsScreen(
                          apiClient: _apiClient,
                          offlineQueue: _offlineQueue,
                          onLogout: () => setState(() => _loggedIn = false),
                        ),
                      ],
                    ),
                    bottomNavigationBar: NavigationBar(
                      selectedIndex: _tabIndex,
                      onDestinationSelected: (i) => setState(() => _tabIndex = i),
                      destinations: const [
                        NavigationDestination(icon: Icon(Icons.home), label: 'Home'),
                        NavigationDestination(icon: Icon(Icons.route), label: 'Tour'),
                        NavigationDestination(icon: Icon(Icons.store), label: 'Dealers'),
                        NavigationDestination(icon: Icon(Icons.person), label: 'Profile'),
                      ],
                    ),
                  ),
                ),
    );
  }
}
