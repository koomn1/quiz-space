// «متجر الإطارات والباقات» — the web's StorePage header and its stars shelf
// (src/pages/StorePage.tsx + src/components/rewards/StarsShelf.tsx) on the app
// tokens. The shelf is the one part of the store that needs no catalog: the
// star bank is read and traded through the app's session function, which
// resolves the same account the web plays into.
import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../models/reward_models.dart';

// The shelf's own palette, taken from StarsShelf.tsx so the two look the same.
const _shelfInk = Color(0xFFFBDFC7);
const _shelfButton = Color(0xFF2AC3BB);
const _shelfButtonInk = Color(0xFF04231F);

class StoreScreen extends StatefulWidget {
  const StoreScreen({super.key, required this.repository});

  final QuizSpaceRepository repository;

  @override
  State<StoreScreen> createState() => _StoreScreenState();
}

class _StoreScreenState extends State<StoreScreen> {
  RewardBalance? _balance;
  List<StoreItem>? _items;
  bool _loading = true;
  bool _busy = false;
  String? _error;
  String? _note;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final balance = await widget.repository.loadRewardBalance();
      if (!mounted) return;
      setState(() {
        _balance = balance;
        _loading = false;
      });
      // The shelf is its own call: a shelf that fails must not take the star
      // balance down with it, and the stars are what the member came for.
      try {
        final items = await widget.repository.loadStoreItems();
        if (mounted) setState(() => _items = items);
      } catch (_) {
        if (mounted) setState(() => _items = const <StoreItem>[]);
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error is MobileSessionException ? error.message : 'تعذر تحميل رصيد النجوم دلوقتي.';
        _loading = false;
      });
    }
  }

  Future<void> _exchange(int amount) async {
    if (_busy || amount < 1) return;
    setState(() {
      _busy = true;
      _note = null;
    });
    try {
      final result = await widget.repository.exchangeStarsForCoins(amount);
      if (!mounted) return;
      setState(() {
        _balance = RewardBalance(stars: result.starsLeft, coins: result.totalCoins);
        _note = 'اتحوّلت لـ${result.coinsAwarded} عملة';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _note = error is MobileSessionException && error.message.trim().isNotEmpty
            ? error.message
            : 'التحويل مش متاح دلوقتي، جرّب تاني بعد شوية.';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _buy(StoreItem item) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _note = null;
    });
    try {
      final purchase = await widget.repository.purchaseStoreItem(item.id);
      if (!mounted) return;
      setState(() => _note = purchase.ok
          ? 'اتضاف «${item.nameAr}» لمخزونك.'
          : (purchase.message.isEmpty ? 'الشراء ماتمّش.' : purchase.message));
      if (purchase.ok) await _load();
    } catch (error) {
      if (!mounted) return;
      setState(() => _note = error is MobileSessionException && error.message.trim().isNotEmpty
          ? error.message
          : 'الشراء مش متاح دلوقتي، جرّب تاني بعد شوية.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return ListView(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
      children: [
        QsEntrance(child: _StoreHeader(coins: _balance?.coins)),
        const SizedBox(height: QsSpace.lg),
        if (_loading)
          const QsCatalogSkeleton(label: 'بنجهّز رصيد نجومك…')
        else if (_error != null)
          QsErrorState(title: 'تعذّر تحميل النجوم', body: _error!, onRetry: _load)
        else if (_balance != null)
          QsEntrance(
            child: StarsShelfView(
              balance: _balance!,
              busy: _busy,
              note: _note,
              onExchange: _exchange,
            ),
          ),
        const SizedBox(height: QsSpace.xl),
        QsSectionHeader(title: 'الإطارات والباقات'),
        const SizedBox(height: QsSpace.sm),
        if (_items == null)
          const QsCatalogSkeleton(cards: 2, label: 'بنجهّز الرف…')
        else if (_items!.isEmpty)
          QsCard(
            padding: const EdgeInsets.all(QsSpace.md),
            child: Text(
              'مفيش حاجة معروضة في المتجر دلوقتي. الرف بيظهر لما يتم نشر عناصر عليه من الموقع.',
              style: QsType.small(t),
            ),
          )
        else
          for (final item in _items!)
            Padding(
              padding: const EdgeInsets.only(bottom: QsSpace.sm),
              child: _ShelfRow(
                item: item,
                busy: _busy,
                onBuy: item.pricedInCash ? null : () => _buy(item),
              ),
            ),
      ],
    );
  }
}

class _StoreHeader extends StatelessWidget {
  const _StoreHeader({this.coins});

  final int? coins;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Container(
      padding: const EdgeInsets.all(QsSpace.lg),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF007472), Color(0xFF005E5C), Color(0xFFEE8361)],
        ),
        borderRadius: BorderRadius.circular(QsRadius.cardLarge),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'متجر الإطارات والباقات',
            style: QsType.title(t).copyWith(color: Colors.white),
          ),
          const SizedBox(height: QsSpace.xs),
          Text(
            'إطارات الملف الشخصي الحصرية وحزم نقاط المكافآت، ونجومك اللي بتجمعها من الألعاب.',
            style: QsType.small(t).copyWith(color: Colors.white.withValues(alpha: .88)),
          ),
          if (coins != null) ...[
            const SizedBox(height: QsSpace.md),
            Row(
              children: [
                const Icon(Icons.monetization_on_rounded, size: 16, color: _shelfInk),
                const SizedBox(width: 6),
                Text(
                  '$coins عملة',
                  style: QsType.body(t).copyWith(color: Colors.white, fontWeight: FontWeight.w800),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// The stars shelf: what the player holds on one side, what those stars turn
/// into on the other. Same copy, same rate and the same buttons as the web.
class StarsShelfView extends StatelessWidget {
  const StarsShelfView({
    super.key,
    required this.balance,
    required this.onExchange,
    this.busy = false,
    this.note,
  });

  final RewardBalance balance;
  final ValueChanged<int> onExchange;
  final bool busy;
  final String? note;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final options = starExchangeOptions(balance.stars);
    return Container(
      padding: const EdgeInsets.all(QsSpace.md),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.centerRight,
          end: Alignment.centerLeft,
          colors: [Color(0xFF007472), Color(0xFF005E5C), Color(0xFF0B2B2A)],
        ),
        borderRadius: BorderRadius.circular(QsRadius.cardLarge),
        border: Border.all(color: _shelfInk.withValues(alpha: .25)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.star_rounded, size: 16, color: _shelfInk),
                    const SizedBox(width: 6),
                    Text(
                      'نجومك من الألعاب',
                      style: QsType.micro(t).copyWith(color: _shelfInk.withValues(alpha: .85)),
                    ),
                  ],
                ),
                const SizedBox(height: QsSpace.sm),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      '${balance.stars}',
                      style: QsType.hero(t).copyWith(fontSize: 34, color: _shelfInk, height: 1),
                    ),
                    const SizedBox(width: 6),
                    Padding(
                      padding: const EdgeInsets.only(bottom: 2),
                      child: Text('نجمة', style: QsType.small(t).copyWith(color: Colors.white.withValues(alpha: .7))),
                    ),
                  ],
                ),
                const SizedBox(height: QsSpace.xs),
                Text(
                  'كل لعبة في الردهة بيديك نجوم: كلمة السر، الذاكرة، وعجلة الحظ. لحد ٩ نجوم في اليوم من كل لعبة.',
                  style: QsType.micro(t).copyWith(color: Colors.white.withValues(alpha: .7), height: 1.7),
                ),
              ],
            ),
          ),
          const SizedBox(height: QsSpace.sm),
          _panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'حوّل النجوم لعملات',
                  style: QsType.micro(t).copyWith(color: _shelfInk.withValues(alpha: .85)),
                ),
                const SizedBox(height: QsSpace.xs),
                Text(
                  balance.stars > 0
                      ? 'النجمة = $starCoinRate عملة. ${balance.stars} نجمة = ${starsToCoins(balance.stars)} عملة.'
                      : 'معندكش نجوم تتحوّل دلوقتي.',
                  style: QsType.small(t).copyWith(color: Colors.white.withValues(alpha: .88)),
                ),
                if (options.isNotEmpty) ...[
                  const SizedBox(height: QsSpace.sm),
                  Wrap(
                    spacing: QsSpace.xs,
                    runSpacing: QsSpace.xs,
                    children: [
                      for (final amount in options)
                        QsPressable(
                          borderRadius: QsRadius.tile,
                          onTap: busy ? null : () => onExchange(amount),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                            decoration: BoxDecoration(
                              color: _shelfButton.withValues(alpha: busy ? .6 : 1),
                              borderRadius: BorderRadius.circular(QsRadius.tile),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(Icons.star_rounded, size: 14, color: _shelfButtonInk),
                                const SizedBox(width: 4),
                                Text(
                                  amount == balance.stars ? 'حوّل $amount (الكل)' : 'حوّل $amount',
                                  style: QsType.small(t).copyWith(color: _shelfButtonInk, fontWeight: FontWeight.w800),
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  '+${starsToCoins(amount)} عملة',
                                  style: QsType.micro(t).copyWith(
                                    color: _shelfButtonInk.withValues(alpha: .7),
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
                if (note != null) ...[
                  const SizedBox(height: QsSpace.xs),
                  Text(note!, style: QsType.micro(t).copyWith(color: _shelfInk)),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _panel({required Widget child}) => Container(
        padding: const EdgeInsets.all(QsSpace.md),
        decoration: BoxDecoration(
          color: Colors.black.withValues(alpha: .25),
          borderRadius: BorderRadius.circular(QsRadius.tile),
        ),
        child: child,
      );
}

/// One row of the shelf: what the item is, what it costs, and whether it can be
/// bought from here.
///
/// The pounds items are shown with their price and no button: that price is a
/// transfer to Vodafone Cash or InstaPay and a review on the site, and a buy
/// button here would be a button that cannot work.
class _ShelfRow extends StatelessWidget {
  const _ShelfRow({required this.item, required this.busy, required this.onBuy});

  final StoreItem item;
  final bool busy;
  final VoidCallback? onBuy;

  String get _price {
    if (item.pricedInCoins) return '${item.priceCoins} عملة';
    if (item.pricedInPoints) return '${item.pricePoints} نقطة';
    if (item.pricedInCash) {
      final value = item.priceEgp == item.priceEgp.roundToDouble()
          ? item.priceEgp.toStringAsFixed(0)
          : item.priceEgp.toStringAsFixed(2);
      return '$value جنيه';
    }
    return 'مجانًا';
  }

  String? get _reason {
    if (item.pricedInCash) {
      return 'ده بيتدفع تحويل على الموقع وبعدها مراجعة، مش من التطبيق.';
    }
    if (item.minPlan != 'free') {
      return 'متاح لباقة ${item.minPlan} على الموقع.';
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final reason = _reason;
    return QsCard(
      padding: const EdgeInsets.all(QsSpace.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(item.nameAr.isEmpty ? item.name : item.nameAr,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: QsType.cardTitle(t).copyWith(fontSize: 15)),
                    if (item.descriptionAr.isNotEmpty)
                      Text(item.descriptionAr,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: QsType.micro(t)),
                  ],
                ),
              ),
              const SizedBox(width: QsSpace.sm),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                decoration: BoxDecoration(
                  color: t.gold.withValues(alpha: .16),
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: t.gold.withValues(alpha: .45)),
                ),
                child: Text(_price,
                    style: QsType.micro(t).copyWith(color: t.text, fontWeight: FontWeight.w800)),
              ),
            ],
          ),
          const SizedBox(height: QsSpace.sm),
          if (item.owned)
            Text('مملوك', style: QsType.micro(t).copyWith(color: t.success, fontWeight: FontWeight.w800))
          else if (reason != null)
            Text(reason, style: QsType.micro(t))
          else
            QsPrimaryButton(
              label: item.free ? 'خده مجانًا' : 'اشتري',
              icon: Icons.shopping_bag_rounded,
              busy: busy,
              height: 40,
              onPressed: busy ? null : onBuy,
            ),
        ],
      ),
    );
  }
}
