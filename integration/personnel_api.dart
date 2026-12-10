import 'dart:convert';
import 'dart:io';

/// Native Flutter/Android adapter for the personnel service. No dependencies.
/// Keep the bearer token in memory, or persist it with secure storage.
class PersonnelApi {
  PersonnelApi(this.baseUrl);
  final String baseUrl;
  String? token;
  final HttpClient _client = HttpClient();

  Future<dynamic> _request(String path, {String method = 'GET', Map<String, dynamic>? body}) async {
    final request = await _client.openUrl(method, Uri.parse('$baseUrl/api$path'));
    request.headers.contentType = ContentType.json;
    if (token != null) request.headers.set('Authorization', 'Bearer $token');
    if (body != null) request.write(jsonEncode(body));
    final response = await request.close();
    final result = jsonDecode(await utf8.decoder.bind(response).join());
    if (response.statusCode >= 400) throw Exception(result['error']);
    return result;
  }

  Future<void> register({required String name, required String mobile, required String password, required String address, String email = ''}) async {
    await _request('/register', method: 'POST', body: {'role': 'resident', 'name': name, 'mobile': mobile, 'password': password, 'address': address, 'email': email});
  }

  Future<Map<String, dynamic>> login(String mobile, String password) async {
    final result = await _request('/login', method: 'POST', body: {'mobile': mobile, 'password': password});
    if (result['user']['role'] != 'resident') throw Exception('Use a resident account.');
    token = result['token'];
    return Map<String, dynamic>.from(result['user']);
  }

  Future<Map<String, dynamic>> submitComplaint(Map<String, dynamic> fields) async => Map<String, dynamic>.from(await _request('/complaints', method: 'POST', body: fields));
  Future<List<dynamic>> complaints() async => List<dynamic>.from(await _request('/complaints'));
  Future<Map<String, dynamic>> complaint(String id) async => Map<String, dynamic>.from(await _request('/complaints/${Uri.encodeComponent(id)}'));
  Future<List<dynamic>> notifications() async => List<dynamic>.from(await _request('/notifications'));
  Future<void> markRead() async { await _request('/notifications/read', method: 'POST', body: {}); }
  Future<void> sendMessage(String id, String text) async { await _request('/complaints/$id/messages', method: 'POST', body: {'text': text}); }
  Future<void> request(String id, String type, String reason) async { await _request('/complaints/$id/requests', method: 'POST', body: {'type': type, 'reason': reason}); }
  Future<void> logout() async { await _request('/logout', method: 'POST', body: {}); token = null; }
  void dispose() => _client.close();
}
