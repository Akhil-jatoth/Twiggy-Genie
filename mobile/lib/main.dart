import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:shared_preferences/shared_preferences.dart';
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
  String _serverUrl = kDefaultUrl;
  bool _ready = false;
  bool _loading = true;
  String? _loadError;

  @override
  void initState() {
    super.initState();
    _initApp();
  }

  Future<void> _initApp() async {
    await Permission.microphone.request();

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
