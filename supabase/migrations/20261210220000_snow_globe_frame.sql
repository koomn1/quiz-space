-- Snow Globe profile frame (React Bits advent calendar, day 8: reactbits.dev/advent/8).
--
-- Seeded hidden on purpose. Every frame the app can show comes from this catalog, and an
-- inactive row is invisible to every member:
--   * getRewardStoreItems() selects only is_active rows, so the store never lists it;
--   * the frame picker only lists frames the member owns, and nothing can be bought that
--     the store does not list;
--   * purchase_reward_item() and activate_reward_frame() both filter is_active, so the
--     database itself refuses to sell or equip it while the row is off.
--
-- Reveal: لوحة الإدارة → كتالوج المكافآت, item `frame_snow_globe`, the eye toggle
-- (admin_set_reward_store_item_visibility). Nothing to deploy and nothing to change in code.
--
-- Price is a placeholder at the admin panel's own default for a new frame (750 points,
-- free plan). Set it there before revealing if it should cost something else.

INSERT INTO public.reward_store_items (
  id,
  item_type,
  name,
  name_ar,
  description,
  description_ar,
  price_points,
  price_egp,
  image_url,
  css_class,
  min_plan,
  sort_order,
  is_featured,
  is_active
) VALUES (
  'frame_snow_globe',
  'frame',
  'Snow Globe',
  'كرة الثلج',
  'Your photo inside a glass snow globe. Grab it and shake the snow.',
  'صورتك جوه كرة ثلج من الزجاج. امسكها ورجّها.',
  750,
  0,
  'clean-assets-replacement/frame-snow-globe.webp',
  NULL,
  'free',
  60,
  false,
  false
)
ON CONFLICT (id) DO NOTHING;
