// A frame of the app's own signup screen, rendered from the real widget tree at
// a phone's size and pixel ratio, with the app's own fonts loaded.
//
// This is a capture tool, not a test: it asserts nothing. It writes two PNGs,
// the sign-in tab and the "حساب جديد" tab, so the screen can be shown without
// waiting for an emulator run.

import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:quizspace_mobile/data/quizspace_repository.dart';
import 'package:quizspace_mobile/design/qs_tokens.dart';
import 'package:quizspace_mobile/screens/auth_screen.dart';

Future<void> _loadFonts() async {
  const families = <String, List<String>>{
    'QsAppFont': ['assets/fonts/QsApp-SemiBold.ttf', 'assets/fonts/QsApp-Heavy.ttf'],
    'Cairo': [
      'assets/fonts/Cairo-400.ttf',
      'assets/fonts/Cairo-600.ttf',
      'assets/fonts/Cairo-700.ttf',
      'assets/fonts/Cairo-800.ttf',
      'assets/fonts/Cairo-900.ttf',
    ],
  };
  // The Material icons the screen draws: without this font every icon renders
  // as an empty box.
  const iconFont = '/tmp/sdk/flutter/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf';
  if (File(iconFont).existsSync()) {
    final icons = FontLoader('MaterialIcons');
    icons.addFont(Future.value(ByteData.view(Uint8List.fromList(File(iconFont).readAsBytesSync()).buffer)));
    await icons.load();
  }

  for (final entry in families.entries) {
    final loader = FontLoader(entry.key);
    for (final path in entry.value) {
      final bytes = File(path).readAsBytesSync();
      loader.addFont(Future.value(ByteData.view(Uint8List.fromList(bytes).buffer)));
    }
    await loader.load();
  }
}

Future<void> _capture(WidgetTester tester, String path) async {
  final boundary = tester.renderObject<RenderRepaintBoundary>(find.byType(RepaintBoundary).first);
  await tester.runAsync(() async {
    final image = await boundary.toImage(pixelRatio: 2.625);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    File(path).writeAsBytesSync(data!.buffer.asUint8List());
  });
  debugPrint('capture: $path');
}

void main() {
  testWidgets('capture the auth screen, both tabs', (tester) async {
    await _loadFonts();

    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final repository = QuizSpaceRepository(
      supabaseUrl: 'https://offline.invalid',
      supabaseAnonKey: 'offline',
    );

    await tester.pumpWidget(RepaintBoundary(
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: QsTheme.light(),
        locale: const Locale('ar'),
        builder: (context, child) => Directionality(textDirection: TextDirection.rtl, child: child!),
        home: AuthScreen(repository: repository),
      ),
    ));
    await tester.pump(const Duration(milliseconds: 600));
    await _capture(tester, '/tmp/f1-signin-top.png');

    await tester.tap(find.text('حساب جديد'));
    await tester.pump(const Duration(milliseconds: 600));
    await _capture(tester, '/tmp/f2-signup-top.png');

    // Jump rather than fling: a ballistic scroll is still moving when the frame
    // is taken, and a half-composited frame is not evidence of anything.
    final position = tester.state<ScrollableState>(find.byType(Scrollable).first).position;
    for (final (offset, name) in [(560.0, '/tmp/f3-stack-1.png'), (980.0, '/tmp/f5-stack-3.png')]) {
      position.jumpTo(offset);
      await tester.pump(const Duration(milliseconds: 400));
      await _capture(tester, name);
    }

    // The same page in the dark theme, both tabs. A different key, so the page
    // starts fresh: the state (and the scroll) does not survive the theme swap.
    await tester.pumpWidget(RepaintBoundary(
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: QsTheme.dark(),
        locale: const Locale('ar'),
        builder: (context, child) => Directionality(textDirection: TextDirection.rtl, child: child!),
        home: AuthScreen(key: const ValueKey('dark'), repository: repository),
      ),
    ));
    await tester.pump(const Duration(milliseconds: 600));
    await _capture(tester, '/tmp/d1-signin-top.png');
    await tester.tap(find.text('حساب جديد'));
    await tester.pump(const Duration(milliseconds: 600));
    await _capture(tester, '/tmp/d2-signup-top.png');
    final darkPosition = tester.state<ScrollableState>(find.byType(Scrollable).first).position;
    darkPosition.jumpTo(560);
    await tester.pump(const Duration(milliseconds: 400));
    await _capture(tester, '/tmp/d3-stack.png');
  });
}
