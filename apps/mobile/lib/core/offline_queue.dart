import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';
import 'api_client.dart';

class QueuedSubmission {
  final String id;
  final String endpoint;
  final Map<String, dynamic> payload;
  final String idempotencyKey;
  final String createdAt;

  QueuedSubmission({
    required this.id,
    required this.endpoint,
    required this.payload,
    required this.idempotencyKey,
    required this.createdAt,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'endpoint': endpoint,
        'payload': payload,
        'idempotencyKey': idempotencyKey,
        'createdAt': createdAt,
      };

  factory QueuedSubmission.fromJson(Map<String, dynamic> json) => QueuedSubmission(
        id: json['id'] as String,
        endpoint: json['endpoint'] as String,
        payload: Map<String, dynamic>.from(json['payload'] as Map),
        idempotencyKey: json['idempotencyKey'] as String,
        createdAt: json['createdAt'] as String,
      );
}

class OfflineQueueService {
  static const String _storageKey = 'viaz_offline_queue_v1';
  final ApiClient apiClient;
  final _uuid = const Uuid();

  OfflineQueueService(this.apiClient);

  Future<List<QueuedSubmission>> getQueue() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getStringList(_storageKey) ?? [];
    return raw.map((e) => QueuedSubmission.fromJson(jsonDecode(e) as Map<String, dynamic>)).toList();
  }

  Future<void> enqueue(String endpoint, Map<String, dynamic> payload) async {
    final prefs = await SharedPreferences.getInstance();
    final current = await getQueue();
    current.add(QueuedSubmission(
      id: _uuid.v4(),
      endpoint: endpoint,
      payload: payload,
      idempotencyKey: _uuid.v4(),
      createdAt: DateTime.now().toUtc().toIso8601String(),
    ));
    await prefs.setStringList(_storageKey, current.map((e) => jsonEncode(e.toJson())).toList());
  }

  Future<int> flushQueue() async {
    final prefs = await SharedPreferences.getInstance();
    final queue = await getQueue();
    if (queue.isEmpty) return 0;

    final remaining = <QueuedSubmission>[];
    int synced = 0;
    for (final item in queue) {
      try {
        await apiClient.dio.post(
          item.endpoint,
          data: item.payload,
          options: Options(headers: {'Idempotency-Key': item.idempotencyKey}),
        );
        synced++;
      } catch (_) {
        remaining.add(item);
      }
    }
    await prefs.setStringList(_storageKey, remaining.map((e) => jsonEncode(e.toJson())).toList());
    return synced;
  }
}
