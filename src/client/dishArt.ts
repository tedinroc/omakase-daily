/**
 * Handcrafted top-down Kyoto ceramic & urushi lacquer SVG illustrations for all 12 OMAKASE dishes.
 * ZERO Unicode food emojis, ZERO external assets, and ZERO duplicate DOM <defs> IDs (fixes iOS Safari WKWebView fill drops!).
 * Mount `getSharedDishDefsSvg()` ONCE in splash.html / game.html before rendering any dishes.
 */

export function getSharedDishDefsSvg(): string {
  return `<svg width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true">
    <defs>
      <radialGradient id="om-pl-rich" cx="38%" cy="32%" r="68%">
        <stop offset="0%" stop-color="#362a26"/>
        <stop offset="68%" stop-color="#1e1715"/>
        <stop offset="100%" stop-color="#100c0b"/>
      </radialGradient>
      <radialGradient id="om-pl-bright" cx="36%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#27322a"/>
        <stop offset="68%" stop-color="#171f19"/>
        <stop offset="100%" stop-color="#0d120f"/>
      </radialGradient>
      <radialGradient id="om-pl-base" cx="38%" cy="32%" r="68%">
        <stop offset="0%" stop-color="#352c20"/>
        <stop offset="68%" stop-color="#1f1912"/>
        <stop offset="100%" stop-color="#120e0a"/>
      </radialGradient>
      <radialGradient id="om-pl-pour" cx="38%" cy="32%" r="68%">
        <stop offset="0%" stop-color="#262e39"/>
        <stop offset="68%" stop-color="#161c24"/>
        <stop offset="100%" stop-color="#0c1015"/>
      </radialGradient>
      <radialGradient id="om-pl-ivory" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#faf4e8"/>
        <stop offset="72%" stop-color="#e3d6c0"/>
        <stop offset="100%" stop-color="#b9a58b"/>
      </radialGradient>
      <linearGradient id="om-otoro" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffa18a"/>
        <stop offset="48%" stop-color="#e85c4a"/>
        <stop offset="100%" stop-color="#b32d22"/>
      </linearGradient>
      <linearGradient id="om-unagi" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#bf5e24"/>
        <stop offset="50%" stop-color="#7c3312"/>
        <stop offset="100%" stop-color="#3a1406"/>
      </linearGradient>
      <linearGradient id="om-uni" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffe178"/>
        <stop offset="52%" stop-color="#f79e24"/>
        <stop offset="100%" stop-color="#c95b0c"/>
      </linearGradient>
      <radialGradient id="om-wasabi" cx="38%" cy="34%" r="64%">
        <stop offset="0%" stop-color="#b8ef8c"/>
        <stop offset="58%" stop-color="#69b84e"/>
        <stop offset="100%" stop-color="#357229"/>
      </radialGradient>
      <radialGradient id="om-matcha" cx="42%" cy="38%" r="60%">
        <stop offset="0%" stop-color="#a2de72"/>
        <stop offset="55%" stop-color="#5d9e3f"/>
        <stop offset="100%" stop-color="#2f5e1e"/>
      </radialGradient>
      <radialGradient id="om-dashi" cx="44%" cy="38%" r="60%">
        <stop offset="0%" stop-color="#ffe085"/>
        <stop offset="58%" stop-color="#d4922c"/>
        <stop offset="100%" stop-color="#7c4610"/>
      </radialGradient>
      <radialGradient id="om-yuzu" cx="40%" cy="35%" r="65%">
        <stop offset="0%" stop-color="#fff48c"/>
        <stop offset="65%" stop-color="#f0c326"/>
        <stop offset="100%" stop-color="#c2860a"/>
      </radialGradient>
      <linearGradient id="om-tamago" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#ffe478"/>
        <stop offset="50%" stop-color="#f0ba32"/>
        <stop offset="100%" stop-color="#c78314"/>
      </linearGradient>
      <linearGradient id="om-tempura" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#fce4a2"/>
        <stop offset="55%" stop-color="#dfa245"/>
        <stop offset="100%" stop-color="#a66619"/>
      </linearGradient>
      <linearGradient id="om-nori" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#19291e"/>
        <stop offset="32%" stop-color="#35523b"/>
        <stop offset="68%" stop-color="#1d2f22"/>
        <stop offset="100%" stop-color="#121e16"/>
      </linearGradient>
      <radialGradient id="om-raku" cx="34%" cy="30%" r="72%">
        <stop offset="0%" stop-color="#5a4d45"/>
        <stop offset="58%" stop-color="#2c2420"/>
        <stop offset="100%" stop-color="#15110f"/>
      </radialGradient>
      <linearGradient id="om-shari" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#fffdf7"/>
        <stop offset="100%" stop-color="#e5dac6"/>
      </linearGradient>
    </defs>
  </svg>`;
}

/** Round Obsidian Bizen-ware stoneware plate (RICH dishes) */
function wrapRichPlate(inner: string): string {
  return `<svg class="dish-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="60" cy="62" r="52" fill="rgba(0,0,0,0.44)"/>
    <circle cx="60" cy="60" r="51" fill="url(#om-pl-rich)" stroke="#d94b38" stroke-width="2.4"/>
    <circle cx="60" cy="60" r="42" fill="none" stroke="rgba(255,210,185,0.12)" stroke-width="1"/>
    ${inner}
  </svg>`;
}

/** Rounded-square Oribe celadon-slate plate (BRIGHT dishes — distinct silhouette!) */
function wrapBrightPlate(inner: string): string {
  return `<svg class="dish-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="11" y="13" width="98" height="98" rx="22" fill="rgba(0,0,0,0.44)"/>
    <rect x="10" y="10" width="100" height="100" rx="22" fill="url(#om-pl-bright)" stroke="#4e9a5e" stroke-width="2.4"/>
    <rect x="19" y="19" width="82" height="82" rx="15" fill="none" stroke="rgba(190,240,195,0.12)" stroke-width="1"/>
    ${inner}
  </svg>`;
}

/** Octagonal gold-rimmed Urushi lacquer plate (BASE dishes — distinct silhouette!) */
function wrapBasePlate(inner: string): string {
  return `<svg class="dish-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <polygon points="36,12 84,12 108,36 108,84 84,108 36,108 12,84 12,36" transform="translate(0,2)" fill="rgba(0,0,0,0.44)"/>
    <polygon points="36,10 84,10 108,34 108,84 84,108 36,108 12,84 12,34" fill="url(#om-pl-base)" stroke="#e0a838" stroke-width="2.4" stroke-linejoin="round"/>
    <polygon points="40,19 80,19 99,38 99,80 80,99 40,99 21,80 21,38" fill="none" stroke="rgba(255,226,155,0.13)" stroke-width="1"/>
    ${inner}
  </svg>`;
}

/** Deep indigo-rimmed ceramic saucer/coaster (POUR dishes) */
function wrapPourPlate(inner: string): string {
  return `<svg class="dish-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="60" cy="62" r="52" fill="rgba(0,0,0,0.44)"/>
    <circle cx="60" cy="60" r="51" fill="url(#om-pl-pour)" stroke="#4a7fb5" stroke-width="2.4"/>
    <circle cx="60" cy="60" r="44" fill="none" stroke="rgba(160,205,255,0.16)" stroke-width="1.1" stroke-dasharray="4 3"/>
    ${inner}
  </svg>`;
}

const DISH_SVGS: Record<number, string> = {
  // 0: Otoro Nigiri (Marbled Coral Fatty Tuna over shari rice)
  0: wrapRichPlate(`
    <rect x="24" y="42" width="72" height="38" rx="17" fill="#f7f2e8" transform="rotate(-14 60 60)"/>
    <path d="M23 54 C28 36, 92 34, 98 54 C101 66, 91 77, 74 79 C52 81, 20 74, 23 54 Z" fill="url(#om-otoro)" transform="rotate(-14 60 60)"/>
    <g stroke="#ffd9d0" stroke-width="2.4" stroke-linecap="round" opacity="0.76" transform="rotate(-14 60 60)">
      <path d="M36 45 C40 55, 38 66, 34 74"/>
      <path d="M50 42 C55 54, 53 67, 48 76"/>
      <path d="M65 41 C70 53, 68 67, 63 77"/>
      <path d="M80 43 C84 54, 82 66, 77 75"/>
    </g>
    <ellipse cx="46" cy="49" rx="18" ry="5" fill="#ffffff" opacity="0.3" transform="rotate(-18 46 49)"/>
  `),

  // 1: Unagi (Unified caramelized kabayaki eel over shari rice with lit nori wrap & sesame)
  1: wrapRichPlate(`
    <g transform="rotate(-11 60 60)">
      <rect x="26" y="54" width="68" height="27" rx="12" fill="url(#om-shari)" stroke="#d6c6ac" stroke-width="1"/>
      <path d="M21 53 C27 36, 93 36, 99 53 C101 65, 91 74, 60 74 C29 74, 19 65, 21 53 Z" fill="url(#om-unagi)" stroke="#e08d47" stroke-width="1.3"/>
      <g stroke="#290b03" stroke-width="2.2" stroke-linecap="round" opacity="0.52">
        <path d="M35 42 C37 52, 36 62, 33 70"/>
        <path d="M48 40 C50 51, 49 63, 46 72"/>
        <path d="M72 40 C74 51, 73 63, 70 72"/>
        <path d="M85 42 C87 52, 86 62, 83 70"/>
      </g>
      <path d="M29 46 C44 40, 76 40, 91 46" fill="none" stroke="#ffcb82" stroke-width="3" stroke-linecap="round" opacity="0.42"/>
      <rect x="53.5" y="38" width="13" height="44" rx="2.5" fill="url(#om-nori)" stroke="#5c8463" stroke-width="1.1"/>
      <g fill="#fce8b8">
        <ellipse cx="37" cy="54" rx="2.6" ry="1.3" transform="rotate(18 37 54)"/>
        <ellipse cx="44" cy="63" rx="2.4" ry="1.2" transform="rotate(-14 44 63)"/>
        <ellipse cx="76" cy="52" rx="2.6" ry="1.3" transform="rotate(14 76 52)"/>
        <ellipse cx="82" cy="62" rx="2.4" ry="1.2" transform="rotate(-20 82 62)"/>
        <ellipse cx="42" cy="48" rx="2.1" ry="1.1"/>
        <ellipse cx="73" cy="62" rx="2.1" ry="1.1"/>
      </g>
    </g>
  `),

  // 2: Uni (Three sculpted overlapping golden Hokkaido sea urchin tongues in crisp gunkan nori cup)
  2: wrapRichPlate(`
    <ellipse cx="60" cy="62" rx="37" ry="33" fill="url(#om-nori)" stroke="#567a5c" stroke-width="2.2"/>
    <ellipse cx="60" cy="60" rx="31" ry="27" fill="#17241a"/>
    <path d="M31 61 C31 44, 44 35, 57 41 C61 48, 53 69, 41 72 C34 72, 31 67, 31 61 Z" fill="url(#om-uni)" stroke="#ffe89c" stroke-width="1"/>
    <path d="M51 39 C64 31, 86 38, 88 53 C87 63, 73 68, 60 63 C50 58, 46 47, 51 39 Z" fill="url(#om-uni)" stroke="#ffe89c" stroke-width="1"/>
    <path d="M40 65 C51 54, 75 56, 84 68 C82 79, 64 86, 48 82 C39 79, 36 72, 40 65 Z" fill="url(#om-uni)" stroke="#ffe89c" stroke-width="1.1"/>
    <g fill="#fff2be" opacity="0.72">
      <circle cx="43" cy="50" r="1.9"/><circle cx="48" cy="56" r="1.6"/><circle cx="39" cy="59" r="1.7"/>
      <circle cx="63" cy="44" r="1.9"/><circle cx="72" cy="47" r="1.8"/><circle cx="79" cy="53" r="1.6"/>
      <circle cx="53" cy="70" r="1.9"/><circle cx="63" cy="73" r="1.8"/><circle cx="72" cy="71" r="1.6"/>
    </g>
    <polygon points="58,55 65,52 63,60 56,59" fill="#fff9cf"/>
  `),

  // 3: Wasabi (Sculpted freshly-grated jade mountain peak over charred bamboo leaf & root slice)
  3: wrapBrightPlate(`
    <path d="M24 72 C34 48, 86 44, 96 66 C84 88, 36 90, 24 72 Z" fill="#234529" stroke="#477a4f" stroke-width="1.5"/>
    <path d="M36 69 C42 42, 56 31, 62 31 C68 31, 80 43, 86 69 C80 79, 44 80, 36 69 Z" fill="url(#om-wasabi)" stroke="#c7f5a3" stroke-width="1.3"/>
    <path d="M46 65 C51 48, 58 39, 62 38 C64 46, 57 59, 46 65 Z" fill="#d9fcb8" opacity="0.55"/>
    <g fill="#2b5e22" opacity="0.42">
      <circle cx="57" cy="49" r="1.8"/><circle cx="68" cy="53" r="2.1"/><circle cx="53" cy="60" r="2"/>
      <circle cx="65" cy="63" r="1.9"/><circle cx="74" cy="64" r="1.7"/><circle cx="61" cy="56" r="1.6"/>
    </g>
    <ellipse cx="78" cy="76" rx="10" ry="5.5" fill="#7aa657" stroke="#c3e59c" stroke-width="1" transform="rotate(-18 78 76)"/>
  `),

  // 4: Yuzu (Sculpted Kyoto golden citrus cross-section with 8 plump pulp petals & dimpled zest)
  4: wrapBrightPlate(`
    <circle cx="60" cy="60" r="38" fill="#db9c12" stroke="#ffe985" stroke-width="2"/>
    <circle cx="60" cy="60" r="33" fill="#fff6cf"/>
    <g fill="url(#om-yuzu)">
      <path d="M60 55 L52 31 C57 29, 63 29, 68 31 Z"/>
      <path d="M63.5 56.5 L75 34 C80 37, 83 41, 86 46 Z"/>
      <path d="M65 60 L89 52 C91 57, 91 63, 89 68 Z"/>
      <path d="M63.5 63.5 L86 74 C83 79, 80 83, 75 86 Z"/>
      <path d="M60 65 L68 89 C63 91, 57 91, 52 89 Z"/>
      <path d="M56.5 63.5 L45 86 C40 83, 37 79, 34 74 Z"/>
      <path d="M55 60 L31 68 C29 63, 29 57, 31 52 Z"/>
      <path d="M56.5 56.5 L34 46 C37 41, 40 37, 45 34 Z"/>
    </g>
    <circle cx="60" cy="60" r="5" fill="#fff9dd"/>
    <ellipse cx="50" cy="45" rx="9" ry="4" fill="#ffffff" opacity="0.34" transform="rotate(-32 50 45)"/>
  `),

  // 5: Shiso (True serrated botanical jade Perilla leaf with crisp veins & dew drops)
  5: wrapBrightPlate(`
    <path d="M60 20 L67 27 L74 28 L77 36 L85 40 L84 49 L90 56 L85 65 L86 73 L78 79 L74 87 L65 89 L60 96 L55 89 L46 87 L42 79 L34 73 L35 65 L30 56 L36 49 L35 40 L43 36 L46 28 L53 27 Z" fill="#358547" stroke="#96e8a4" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M60 22 L60 95" stroke="#ccf8d4" stroke-width="2.2" stroke-linecap="round"/>
    <g stroke="#a8edb5" stroke-width="1.6" stroke-linecap="round" fill="none">
      <path d="M60 39 L44 48"/><path d="M60 39 L76 48"/>
      <path d="M60 55 L39 64"/><path d="M60 55 L81 64"/>
      <path d="M60 71 L45 79"/><path d="M60 71 L75 79"/>
    </g>
    <circle cx="48" cy="43" r="2.6" fill="#e6fff0" opacity="0.84"/>
    <circle cx="71" cy="62" r="2.2" fill="#e6fff0" opacity="0.72"/>
  `),

  // 6: Tamago (Beveled golden folded tamagoyaki over shari rice with lit emerald-black nori wrap)
  6: wrapBasePlate(`
    <g transform="rotate(-8 60 60)">
      <rect x="30" y="64" width="60" height="22" rx="10" fill="url(#om-shari)" stroke="#d6c6ac" stroke-width="1"/>
      <rect x="25" y="34" width="70" height="44" rx="11" fill="url(#om-tamago)" stroke="#fff3b5" stroke-width="1.7"/>
      <path d="M28 65 L92 65" stroke="#a6610c" stroke-width="2" opacity="0.45"/>
      <path d="M29 72 L91 72" stroke="#9e5b0a" stroke-width="1.6" opacity="0.4"/>
      <path d="M31 44 C46 39, 74 39, 89 44" fill="none" stroke="#fff8cf" stroke-width="3.2" stroke-linecap="round" opacity="0.52"/>
      <rect x="53" y="33" width="14" height="54" rx="2.5" fill="url(#om-nori)" stroke="#5c8463" stroke-width="1.2"/>
    </g>
  `),

  // 7: Tempura (Lacy crispy golden tempura prawn with ruffled batter & scarlet fanned tail)
  7: wrapBasePlate(`
    <path d="M84 44 L101 35 L95 49 L103 57 L87 55 Z" fill="#df3e29" stroke="#ff9d87" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M28 76 C24 64, 30 51, 41 44 C48 39, 58 37, 68 39 C76 40, 84 41, 88 46 C91 53, 83 62, 72 62 C61 62, 54 68, 49 76 C44 84, 32 85, 28 76 Z" fill="url(#om-tempura)" stroke="#fff3c4" stroke-width="1.7"/>
    <g fill="#fff2ba" stroke="#c98524" stroke-width="0.6" opacity="0.88">
      <circle cx="42" cy="52" r="4"/><circle cx="54" cy="46" r="4.3"/><circle cx="68" cy="46" r="3.8"/>
      <circle cx="37" cy="64" r="3.8"/><circle cx="49" cy="58" r="3.2"/><circle cx="62" cy="54" r="3.2"/>
      <circle cx="37" cy="76" r="3.4"/><circle cx="79" cy="50" r="3"/>
    </g>
  `),

  // 8: Ikura (Jewel-like ruby salmon roe pearls heaped in nori cup)
  8: wrapBasePlate(`
    <circle cx="60" cy="60" r="35" fill="#162118" stroke="#314233" stroke-width="2.6"/>
    <g>
      <circle cx="48" cy="47" r="7.5" fill="#e63d1e"/><circle cx="62" cy="44" r="7.5" fill="#f04b24"/><circle cx="75" cy="50" r="7.5" fill="#df361a"/>
      <circle cx="43" cy="60" r="7.5" fill="#f25027"/><circle cx="57" cy="58" r="8" fill="#fa5828"/><circle cx="71" cy="62" r="7.5" fill="#e8401e"/>
      <circle cx="49" cy="73" r="7.5" fill="#df361a"/><circle cx="63" cy="73" r="7.5" fill="#f04b24"/><circle cx="76" cy="70" r="6.8" fill="#d93218"/>
    </g>
    <g fill="#ffd89e" opacity="0.85">
      <circle cx="46" cy="45" r="2.1"/><circle cx="60" cy="42" r="2.1"/><circle cx="73" cy="48" r="2"/>
      <circle cx="41" cy="58" r="2.1"/><circle cx="55" cy="55" r="2.4"/><circle cx="69" cy="60" r="2.1"/>
      <circle cx="47" cy="71" r="2"/><circle cx="61" cy="71" r="2"/>
    </g>
  `),

  // 9: Matcha (Hand-thrown Kyoto Raku chawan tea bowl with swirled whisked emerald crema foam)
  9: wrapPourPlate(`
    <path d="M60 20 C82 19, 100 36, 99 60 C98 83, 81 100, 59 99 C37 100, 20 82, 21 59 C20 37, 38 21, 60 20 Z" fill="url(#om-raku)" stroke="#a38a72" stroke-width="2.6"/>
    <circle cx="60" cy="60" r="31" fill="url(#om-matcha)" stroke="#1e3d13" stroke-width="1.4"/>
    <path d="M36 55 C44 38, 72 38, 81 51 C85 59, 77 73, 62 72 C49 71, 47 56, 58 53 C65 51, 71 57, 67 63" fill="none" stroke="#d5f7b0" stroke-width="4.5" stroke-linecap="round" opacity="0.58"/>
    <path d="M40 50 C49 41, 69 41, 77 50" fill="none" stroke="#efffd9" stroke-width="2.2" stroke-linecap="round" opacity="0.68"/>
    <g fill="#f0ffdb" opacity="0.82">
      <circle cx="46" cy="58" r="1.8"/><circle cx="55" cy="47" r="1.5"/><circle cx="72" cy="55" r="2"/>
      <circle cx="61" cy="67" r="1.6"/><circle cx="75" cy="64" r="1.4"/><circle cx="49" cy="66" r="1.4"/>
    </g>
  `),

  // 10: Sake (Iconic Kutani porcelain Tokkuri carafe + glowing Ochoko cup — zero archery target!)
  10: wrapPourPlate(`
    <g transform="rotate(-18 52 58)">
      <ellipse cx="48" cy="66" rx="22" ry="26" fill="url(#om-pl-ivory)" stroke="#2c4e78" stroke-width="2.2"/>
      <path d="M36 44 C37 32, 41 25, 43 22 L53 22 C55 25, 59 32, 60 44 Z" fill="url(#om-pl-ivory)" stroke="#2c4e78" stroke-width="2"/>
      <ellipse cx="48" cy="22" rx="6" ry="2.4" fill="#d9eaf7" stroke="#2c4e78" stroke-width="1.6"/>
      <path d="M29 58 Q48 64 67 58" fill="none" stroke="#355f91" stroke-width="3"/>
      <path d="M29 66 Q48 72 67 66" fill="none" stroke="#355f91" stroke-width="1.6" stroke-dasharray="3 3"/>
      <ellipse cx="40" cy="58" rx="4" ry="12" fill="#ffffff" opacity="0.45"/>
    </g>
    <circle cx="84" cy="76" r="15" fill="url(#om-pl-ivory)" stroke="#355f91" stroke-width="2"/>
    <circle cx="84" cy="76" r="10" fill="#d7ecf7"/>
    <circle cx="84" cy="76" r="6" fill="none" stroke="#355f91" stroke-width="1.6"/>
    <circle cx="81" cy="73" r="2" fill="#ffffff" opacity="0.75"/>
  `),

  // 11: Dashi (Maki-e black & gold lacquer wan bowl with folded kombu, golden yuzu twist & asymmetrical negi)
  11: wrapPourPlate(`
    <circle cx="60" cy="62" r="39" fill="#17110e" stroke="#e0ad4c" stroke-width="3"/>
    <circle cx="60" cy="62" r="34.5" fill="none" stroke="#f6d584" stroke-width="0.9" opacity="0.72"/>
    <circle cx="60" cy="62" r="31.5" fill="url(#om-dashi)"/>
    <path d="M35 66 C40 56, 56 54, 65 65 C60 76, 42 78, 35 66 Z" fill="#244225" stroke="#5c8a56" stroke-width="1.2" opacity="0.9"/>
    <path d="M62 49 C71 45, 81 51, 78 60 C74 56, 68 53, 62 49 Z" fill="#ffe15c" stroke="#fff7bf" stroke-width="1"/>
    <g stroke="#8be076" stroke-width="2.5" fill="none">
      <ellipse cx="69" cy="70" rx="5.2" ry="3.8" transform="rotate(-24 69 70)"/>
      <ellipse cx="52" cy="49" rx="4.2" ry="3" transform="rotate(20 52 49)"/>
    </g>
    <g stroke="#fff5d9" stroke-width="2.1" stroke-linecap="round" fill="none" opacity="0.72">
      <path d="M47 36 Q43 29 48 22"/>
      <path d="M60 32 Q56 25 61 18"/>
      <path d="M73 36 Q69 29 74 22"/>
    </g>
  `),
};

export function getDishSvg(dishId: number): string {
  return DISH_SVGS[dishId] ?? DISH_SVGS[0]!;
}
