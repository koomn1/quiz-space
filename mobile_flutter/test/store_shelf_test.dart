// The store's shelf: the rows the site publishes, priced as the site prices
// them, bought on the server, and honest about the ones that cannot be bought
// from the app.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:quizspace_mobile/data/quizspace_repository.dart';
import 'package:quizspace_mobile/design/qs_tokens.dart';
import 'package:quizspace_mobile/models/reward_models.dart';
import 'package:quizspace_mobile/screens/store_screen.dart';

StoreItem _item(
  String id, {
  int coins = 0,
  int points = 0,
  double egp = 0,
  String plan = 'free',
  bool owned = false,
}) =>
    StoreItem(
      id: id,
      type: 'frame',
      name: id,
      nameAr: 'عنصر $id',
      description: '',
      descriptionAr: 'وصف $id',
      pricePoints: points,
      priceCoins: coins,
      priceEgp: egp,
      minPlan: plan,
      featured: false,
      imageUrl: null,
      owned: owned,
    );

class _Stub extends QuizSpaceRepository {
  _Stub(this.items)
      : super(supabaseUrl: 'https://offline.invalid', supabaseAnonKey: 'offline');

  final List<StoreItem> items;
  final List<String> purchased = [];
  int shelfReads = 0;

  @override
  Future<RewardBalance> loadRewardBalance() async =>
      const RewardBalance(stars: 4, coins: 900);

  @override
  Future<List<StoreItem>> loadStoreItems() async {
    shelfReads += 1;
    return items;
  }

  @override
  Future<StorePurchase> purchaseStoreItem(String itemId) async {
    purchased.add(itemId);
    return const StorePurchase(ok: true, message: 'ok', coins: 850, points: null);
  }
}

Future<void> _loadFonts() async {
  Future<void> load(String family, List<String> files) async {
    final loader = FontLoader(family);
    for (final file in files) {
      loader.addFont(rootBundle.load(file));
    }
    await loader.load();
  }

  await load('QsGameBody', [
    'assets/fonts/IBMPlexSansArabic-Regular.ttf',
    'assets/fonts/IBMPlexSansArabic-Medium.ttf',
    'assets/fonts/IBMPlexSansArabic-SemiBold.ttf',
    'assets/fonts/IBMPlexSansArabic-Bold.ttf',
  ]);
  await load('QsGameDisplay', ['assets/fonts/BalooBhaijaan2.ttf']);
  await load('QsAppFont', [
    'assets/fonts/QsApp-SemiBold.ttf',
    'assets/fonts/QsApp-Heavy.ttf',
  ]);
}

Future<void> _pump(WidgetTester tester, _Stub stub) async {
  tester.view.physicalSize = const Size(390 * 3, 1400 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(MaterialApp(
    theme: QsTheme.light(),
    home: Scaffold(body: SafeArea(child: StoreScreen(repository: stub))),
  ));
  await tester.pump(const Duration(milliseconds: 300));
  await tester.pump(const Duration(milliseconds: 300));
}

void main() {
  setUpAll(_loadFonts);

  testWidgets('the shelf prices a row the way the site prices it', (tester) async {
    final stub = _Stub([
      _item('coins', coins: 120),
      _item('points', points: 500),
      _item('cash', egp: 150),
      _item('mine', coins: 80, owned: true),
    ]);
    await _pump(tester, stub);

    expect(find.text('120 عملة'), findsOneWidget);
    expect(find.text('500 نقطة'), findsOneWidget);
    expect(find.text('150 جنيه'), findsOneWidget);
    expect(find.text('مملوك'), findsOneWidget);

    // The pounds row is priced and not sellable here, with the reason said out
    // loud instead of a button that cannot work.
    expect(find.text('ده بيتدفع تحويل على الموقع وبعدها مراجعة، مش من التطبيق.'), findsOneWidget);
    // Two rows can be bought (coins and points); the pounds row and the owned
    // one have no button, so exactly two are on the page.
    expect(find.text('اشتري'), findsNWidgets(2));

    // A coins row buys on the server, and the shelf is read again after it.
    expect(stub.shelfReads, 1);
    final buy = find.text('اشتري').first;
    await tester.ensureVisible(buy);
    await tester.pump(const Duration(milliseconds: 60));
    await tester.tap(buy);
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));

    expect(stub.purchased, ['coins']);
    expect(stub.shelfReads, 2, reason: 'the shelf was not reloaded after the purchase');
  });

  testWidgets('an empty shelf says nothing is published', (tester) async {
    await _pump(tester, _Stub(const []));
    expect(
      find.text('مفيش حاجة معروضة في المتجر دلوقتي. الرف بيظهر لما يتم نشر عناصر عليه من الموقع.'),
      findsOneWidget,
    );
  });
}
