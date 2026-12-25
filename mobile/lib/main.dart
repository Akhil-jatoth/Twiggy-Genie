import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:speech_to_text/speech_to_text.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

const Color kBgColor = Color(0xFF0B0714);
const Color kSaffron = Color(0xFFFF6B2C);
const Color kPink = Color(0xFFFF3D81);
const Color kMint = Color(0xFF2EE6A6);
const Color kInk = Color(0xFFF7F3FF);

const String kDefaultUrl = String.fromEnvironment(
  'APP_URL',
  defaultValue: 'http://10.175.108.46:3000',
);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: kBgColor,
      statusBarIconBrightness: Brightness.light,
      systemNavigationBarColor: kBgColor,
      systemNavigationBarIconBrightness: Brightness.light,
    ),
  );
  runApp(const TwiggyGenieApp());
}

class TwiggyGenieApp extends StatelessWidget {
  const TwiggyGenieApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Twiggy Genie',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark().copyWith(
        scaffoldBackgroundColor: kBgColor,
        colorScheme: const ColorScheme.dark(
          surface: kBgColor,
          primary: kSaffron,
          secondary: kPink,
          tertiary: kMint,
        ),
      ),
      home: const GenieWebShell(),
    );
  }
}

class GenieWebShell extends StatefulWidget {
  const GenieWebShell({super.key});

  @override
  State<GenieWebShell> createState() => _GenieWebShellState();
}

class _GenieWebShellState extends State<GenieWebShell> {
  static const _prefKeyUrl = 'twiggy_server_url';

  WebViewController? _controller;
  final FlutterTts _tts = FlutterTts();
  final SpeechToText _stt = SpeechToText();
  bool _sttInitialized = false;
  bool _voiceActive = false;
  bool _isSpeaking = false;
  String _afterSpeakState = 'STANDBY';
  bool _hinglish = false;
  String _lastRecognizedWords = '';
  bool _sentFinalForUtterance = false;

  String _serverUrl = kDefaultUrl;
  bool _ready = false;
  bool _loading = true;
  String? _loadError;

  @override
  void initState() {
    super.initState();
    _initApp();
  }

  @override
  void dispose() {
    _tts.stop();
    _stt.stop();
    super.dispose();
  }

  Future<void> _initVoiceEngines() async {
    await _tts.setLanguage('en-IN');
    await _tts.setPitch(1.05);
    await _tts.setSpeechRate(0.46);
    await _tts.awaitSpeakCompletion(true);

    // Prefer a polite Indian/English female voice if available on the device
    try {
      final rawVoices = await _tts.getVoices;
      if (rawVoices is List) {
        Map<Object?, Object?>? chosen;
        int bestScore = -999;
        for (final item in rawVoices) {
          if (item is Map) {
            final name = (item['name'] ?? '').toString().toLowerCase();
            final locale = (item['locale'] ?? '').toString().toLowerCase();
            if (!locale.startsWith('en-in') && !locale.startsWith('en-gb') && !locale.startsWith('en-us')) {
              continue;
            }
            int score = 0;
            if (locale.startsWith('en-in')) score += 40;
            if (name.contains('female') ||
                name.contains('neerja') ||
                name.contains('heera') ||
                name.contains('swara') ||
                name.contains('aditi') ||
                name.contains('ene') ||
                name.contains('ena') ||
                name.contains('iob')) {
              score += 50;
            }
            if (name.contains('network')) score += 10;
            if (name.contains('male') ||
                name.contains('enc') ||
                name.contains('end') ||
                name.contains('ravi') ||
                name.contains('hemant') ||
                name.contains('prabhat') ||
                name.contains('madhur')) {
              score -= 100;
            }
            if (score > bestScore) {
              bestScore = score;
              chosen = item;
            }
          }
        }
        if (chosen != null && bestScore > 0) {
          await _tts.setVoice({
            'name': chosen['name'].toString(),
            'locale': chosen['locale'].toString(),
          });
        }
      }
    } catch (_) {
      // Fallback to default en-IN voice
    }

    _tts.setCompletionHandler(() {
      _isSpeaking = false;
      _notifyJs('onSpeakDone', {'afterState': _afterSpeakState});
      if (_voiceActive) {
        _startListening();
      }
    });

    _tts.setErrorHandler((_) {
      _isSpeaking = false;
      _notifyJs('onSpeakDone', {'afterState': _afterSpeakState});
    });
  }

  Future<void> _notifyJs(String method, Map<String, dynamic> payload) async {
    final ctrl = _controller;
    if (ctrl == null) return;
    final jsonStr = jsonEncode(payload);
    await ctrl.runJavaScript(
      'window.__twiggyNativeVoice && window.__twiggyNativeVoice.$method($jsonStr);',
    );
  }

  Future<void> _startListening() async {
    if (!_voiceActive || _isSpeaking) return;
    final micStatus = await Permission.microphone.request();
    if (!micStatus.isGranted) return;

    if (!_sttInitialized) {
      _sttInitialized = await _stt.initialize(
        onStatus: (status) {
          if (status == 'done' || status == 'notListening') {
            if (_lastRecognizedWords.trim().isNotEmpty && !_sentFinalForUtterance) {
              _sentFinalForUtterance = true;
              _notifyJs('onSpeechResult', {
                'transcript': _lastRecognizedWords.trim(),
                'isFinal': true,
              });
              _lastRecognizedWords = '';
            }
            if (_voiceActive && !_isSpeaking) {
              Future<void>.delayed(const Duration(milliseconds: 300), () {
                if (_voiceActive && !_isSpeaking && !_stt.isListening) {
                  _startListening();
                }
              });
            }
          }
        },
        onError: (_) {
          if (_voiceActive && !_isSpeaking) {
            Future<void>.delayed(const Duration(milliseconds: 600), () {
              if (_voiceActive && !_isSpeaking && !_stt.isListening) {
                _startListening();
              }
            });
          }
        },
      );
    }

    if (!_sttInitialized || _stt.isListening) return;

    _lastRecognizedWords = '';
    _sentFinalForUtterance = false;

    await _stt.listen(
      listenOptions: SpeechListenOptions(
        localeId: _hinglish ? 'hi_IN' : 'en_IN',
        partialResults: true,
        listenMode: ListenMode.dictation,
      ),
      onResult: (result) {
        final words = result.recognizedWords.trim();
        if (words.isNotEmpty) {
          _lastRecognizedWords = words;
        }
        if (result.finalResult) {
          _sentFinalForUtterance = true;
          _lastRecognizedWords = '';
        }
        _notifyJs('onSpeechResult', {
          'transcript': result.recognizedWords,
          'isFinal': result.finalResult,
        });
      },
    );
  }

  Future<void> _handleBridgeMessage(String raw) async {
    try {
      final data = jsonDecode(raw) as Map<String, dynamic>;
      final action = data['action']?.toString() ?? '';
      _hinglish = data['hinglish'] == true;

      if (action == 'speak') {
        final text = data['text']?.toString() ?? '';
        _afterSpeakState = data['afterState']?.toString() ?? 'STANDBY';
        final reqLocale = data['locale']?.toString();
        if (text.isEmpty) {
          _notifyJs('onSpeakDone', {'afterState': _afterSpeakState});
          return;
        }
        _isSpeaking = true;
        if (_stt.isListening) {
          await _stt.stop();
        }
        await _tts.setLanguage(
          reqLocale != null && reqLocale.isNotEmpty
              ? reqLocale
              : (_hinglish ? 'hi-IN' : 'en-IN'),
        );
        await _tts.stop();
        await _tts.speak(text);
      } else if (action == 'stopSpeaking') {
        _isSpeaking = false;
        await _tts.stop();
        if (_voiceActive) {
          await _startListening();
        }
      } else if (action == 'startListening') {
        _voiceActive = true;
        await _startListening();
      } else if (action == 'stop') {
        _voiceActive = false;
        _isSpeaking = false;
        await _tts.stop();
        await _stt.stop();
      }
    } catch (_) {
      // Ignore malformed bridge messages
    }
  }

  Future<void> _initApp() async {
    await Permission.microphone.request();
    await _initVoiceEngines();

    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString(_prefKeyUrl);
    final targetUrl = (saved != null && saved.isNotEmpty) ? saved : kDefaultUrl;

    final params = const PlatformWebViewControllerCreationParams();
    final controller = WebViewController.fromPlatformCreationParams(
      params,
      onPermissionRequest: (request) async {
        final status = await Permission.microphone.request();
        if (status.isGranted) {
          await request.grant();
        } else {
          await request.deny();
        }
      },
    )
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(kBgColor)
      ..addJavaScriptChannel(
        'TwiggyVoiceBridge',
        onMessageReceived: (msg) => _handleBridgeMessage(msg.message),
      )
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageStarted: (_) {
            if (!mounted) return;
            setState(() {
              _loading = true;
              _loadError = null;
            });
          },
          onPageFinished: (_) {
            if (!mounted) return;
            setState(() {
              _loading = false;
            });
          },
          onWebResourceError: (error) {
            if (error.isForMainFrame == true && mounted) {
              setState(() {
                _loading = false;
                _loadError = error.description;
              });
            }
          },
        ),
      );

    final platform = controller.platform;
    if (platform is AndroidWebViewController) {
      await platform.setMediaPlaybackRequiresUserGesture(false);
    }

    await controller.loadRequest(Uri.parse(targetUrl));

    if (!mounted) return;
    setState(() {
      _serverUrl = targetUrl;
      _controller = controller;
      _ready = true;
    });
  }

  Future<void> _saveAndLoadUrl(String raw) async {
    final cleaned = raw.trim().replaceAll(RegExp(r'/+$'), '');
    if (cleaned.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefKeyUrl, cleaned);
    setState(() {
      _serverUrl = cleaned;
      _loadError = null;
      _loading = true;
    });
    await _controller?.loadRequest(Uri.parse(cleaned));
  }

  void _openServerDialog() {
    final textCtrl = TextEditingController(text: _serverUrl);
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF150E24),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: BorderSide(color: kInk.withValues(alpha: 0.14)),
        ),
        title: const Text('Server URL', style: TextStyle(color: kInk)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: textCtrl,
              style: const TextStyle(color: kInk, fontSize: 13),
              decoration: InputDecoration(
                hintText: 'http://10.175.108.46:3000',
                hintStyle: TextStyle(color: kInk.withValues(alpha: 0.4)),
                filled: true,
                fillColor: Colors.black26,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                ActionChip(
                  label: const Text('PC Wi-Fi'),
                  onPressed: () => textCtrl.text = 'http://10.175.108.46:3000',
                ),
                ActionChip(
                  label: const Text('Emulator'),
                  onPressed: () => textCtrl.text = 'http://10.0.2.2:3000',
                ),
              ],
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: kSaffron),
            onPressed: () {
              Navigator.pop(ctx);
              _saveAndLoadUrl(textCtrl.text);
            },
            child: const Text('Connect', style: TextStyle(color: kBgColor)),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final ctrl = _controller;
        if (ctrl != null && await ctrl.canGoBack()) {
          await ctrl.goBack();
        } else {
          await SystemNavigator.pop();
        }
      },
      child: Scaffold(
        backgroundColor: kBgColor,
        body: SafeArea(
          child: !_ready || _controller == null
              ? const Center(
                  child: CircularProgressIndicator(color: kSaffron),
                )
              : Stack(
                  children: [
                    WebViewWidget(controller: _controller!),
                    if (_loading)
                      const Positioned(
                        top: 0,
                        left: 0,
                        right: 0,
                        child: LinearProgressIndicator(
                          minHeight: 2,
                          color: kSaffron,
                          backgroundColor: Colors.transparent,
                        ),
                      ),
                    if (_loadError != null)
                      Container(
                        color: kBgColor,
                        padding: const EdgeInsets.all(24),
                        child: Center(
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Text(
                                'Cannot reach Twiggy Genie server',
                                style: TextStyle(
                                  color: kInk,
                                  fontSize: 18,
                                  fontWeight: FontWeight.bold,
                                ),
                                textAlign: TextAlign.center,
                              ),
                              const SizedBox(height: 8),
                              Text(
                                'URL: $_serverUrl\n$_loadError',
                                style: TextStyle(
                                  color: kInk.withValues(alpha: 0.65),
                                  fontSize: 12,
                                ),
                                textAlign: TextAlign.center,
                              ),
                              const SizedBox(height: 20),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  FilledButton(
                                    style: FilledButton.styleFrom(
                                      backgroundColor: kMint,
                                      foregroundColor: kBgColor,
                                    ),
                                    onPressed: () {
                                      setState(() {
                                        _loadError = null;
                                        _loading = true;
                                      });
                                      _controller?.reload();
                                    },
                                    child: const Text('Retry'),
                                  ),
                                  const SizedBox(width: 12),
                                  OutlinedButton(
                                    onPressed: _openServerDialog,
                                    child: const Text('Change URL'),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
        ),
      ),
    );
  }
}
