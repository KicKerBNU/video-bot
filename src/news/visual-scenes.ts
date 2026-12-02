/** Theme B-roll pools for library lookup + 7-day rotation. */

export interface VisualSceneDef {
  id: string;
  searchQuery: string;
  scene: string;
}

export interface VisualThemeRule {
  category: string;
  test: RegExp;
  scenes: VisualSceneDef[];
}

export const VISUAL_ROTATION_DAYS = 7;

export const VISUAL_THEME_RULES: VisualThemeRule[] = [
  {
    category: 'security',
    test: /\b(security|cyber|hack|breach|malware|ransomware|vulnerabilit)\b/,
    scenes: [
      {
        id: 'soc-ops-desk',
        searchQuery: 'security operations desk dark monitors',
        scene:
          'dim security operations desk with several blank unmarked monitors turned off, headset resting on desk, cool teal ambient light, empty chairs, no readable text',
      },
      {
        id: 'server-aisle-amber',
        searchQuery: 'data center aisle amber alert light',
        scene:
          'long data center server aisle with soft amber warning beacon glow, thick cables, cold corridor perspective, no logos or readable labels',
      },
      {
        id: 'cable-workbench',
        searchQuery: 'network cable workbench tools',
        scene:
          'cluttered network engineering workbench with ethernet cables and hand tools under warm task lighting, no screens with text, editorial photo',
      },
      {
        id: 'fiber-conduit-night',
        searchQuery: 'fiber optic conduit corridor night',
        scene:
          'utility corridor of fiber optic conduits at night with cyan LED reflections, industrial atmosphere, no signage',
      },
      {
        id: 'laptop-glow-dark',
        searchQuery: 'person laptop glow dark room',
        scene:
          'anonymous person seen from behind at a laptop in a dark room, soft screen glow only with no readable UI, tense quiet atmosphere',
      },
      {
        id: 'cctv-rain-alley',
        searchQuery: 'security camera rainy alley night',
        scene:
          'rain-soaked building exterior with a security camera overlooking a narrow alley at night, wet asphalt reflections, no logos',
      },
      {
        id: 'incident-war-room',
        searchQuery: 'empty incident response conference room',
        scene:
          'empty incident response conference room with coffee cups and blank sticky notes on a table, harsh fluorescent light, tense editorial photo, no readable writing',
      },
      {
        id: 'network-rack-closet',
        searchQuery: 'open network rack ethernet closet',
        scene:
          'open network equipment rack in a small closet with tangled ethernet cables and emergency lighting, no brand marks or readable labels',
      },
    ],
  },
  {
    category: 'ipo',
    test: /\b(ipo|stock exchange|nasdaq|nyse|wall street|public listing|goes public|share price|equity offering)\b/,
    scenes: [
      {
        id: 'nyse-facade',
        searchQuery: 'wall street stock exchange',
        scene:
          'New York Stock Exchange building facade and Wall Street financial district, Charging Bull area, American flags, stone architecture, busy Manhattan street, golden hour',
      },
      {
        id: 'wall-street-canyon',
        searchQuery: 'wall street canyon skyscrapers',
        scene:
          'Wall Street canyon looking up at stone and glass skyscrapers, American flags, busy sidewalk, late afternoon light, no readable signage',
      },
      {
        id: 'trading-floor-empty',
        searchQuery: 'empty trading floor desks',
        scene:
          'empty modern trading floor with blank unmarked monitors turned off, rows of desks, cool daylight through windows, no logos or text',
      },
    ],
  },
  {
    category: 'funding',
    test: /\b(funding|financing|investment|investors|raises? \$|series [a-d]|valuation|capital raise|billion.?dollar round)\b/,
    scenes: [
      {
        id: 'finance-skyline',
        searchQuery: 'financial district skyline',
        scene:
          'Manhattan financial district skyline with glass skyscrapers, Wall Street canyon, luxury office tower exteriors, reflective windows, dusk city lights',
      },
      {
        id: 'glass-tower-dusk',
        searchQuery: 'glass office tower dusk',
        scene:
          'single glass corporate tower at dusk with warm interior lights, reflective facade, editorial architecture photo, no logos',
      },
      {
        id: 'boardroom-empty',
        searchQuery: 'empty corporate boardroom skyline',
        scene:
          'empty corporate boardroom table with city skyline through floor-to-ceiling windows, soft dusk light, no screens with text',
      },
    ],
  },
  {
    category: 'merger',
    test: /\b(merger|acquisition|acquires|buyout|takeover)\b/,
    scenes: [
      {
        id: 'twin-towers',
        searchQuery: 'corporate skyscraper handshake skyline',
        scene:
          'two modern glass corporate towers facing each other in a financial district, dramatic sky, editorial architecture photography',
      },
      {
        id: 'glass-bridge',
        searchQuery: 'skybridge between office towers',
        scene:
          'glass skybridge connecting two office towers above a city street, overcast sky, corporate architecture, no logos',
      },
    ],
  },
  {
    category: 'chips',
    test: /\b(gpu|chip|semiconductor|nvidia|intel|tsmc|foundry|silicon)\b/,
    scenes: [
      {
        id: 'wafer-cleanroom',
        searchQuery: 'semiconductor chip factory',
        scene:
          'close-up of semiconductor wafers and GPU hardware in a cleanroom fab, cyan lighting, precision machinery, no readable markings',
      },
      {
        id: 'cleanroom-corridor',
        searchQuery: 'semiconductor cleanroom corridor',
        scene:
          'long semiconductor cleanroom corridor with suited technicians blurred in distance, cyan sterile lighting, no logos',
      },
      {
        id: 'gpu-heatsink',
        searchQuery: 'gpu heatsink circuit board macro',
        scene:
          'macro photograph of a GPU heatsink and circuit board components, dramatic side light, no brand marks or readable text',
      },
    ],
  },
  {
    category: 'data-center',
    test: /\b(data center|infrastructure|cloud|server farm|compute)\b/,
    scenes: [
      {
        id: 'server-aisle-blue',
        searchQuery: 'data center server aisle',
        scene:
          'long aisle of data center server racks with blue LED glow, thick power cables, cold corridor perspective',
      },
      {
        id: 'server-cage',
        searchQuery: 'data center server cage',
        scene:
          'locked server cage aisle with dense rack equipment and blue LED glow, cold foggy atmosphere, no readable labels',
      },
      {
        id: 'cooling-pipes',
        searchQuery: 'data center cooling pipes',
        scene:
          'data center cooling infrastructure with large pipes and valves beside server rows, industrial teal lighting, no logos',
      },
    ],
  },
  {
    category: 'consumers',
    test: /\b(users|consumers?|mobile app|smartphone|chatbot|assistant)\b/,
    scenes: [
      {
        id: 'phones-plaza-night',
        searchQuery: 'people using smartphones city',
        scene:
          'crowded modern city plaza at night, people holding smartphones with soft glowing screens turned away from camera so no UI is readable, neon bokeh',
      },
      {
        id: 'commute-phones',
        searchQuery: 'commuters smartphones subway',
        scene:
          'commuters on a subway platform holding smartphones with screens turned away, cool fluorescent light, no readable UI or ads',
      },
    ],
  },
  {
    category: 'robots',
    test: /\b(robot|humanoid|automation|factory)\b/,
    scenes: [
      {
        id: 'humanoid-factory',
        searchQuery: 'humanoid robot factory',
        scene:
          'humanoid robot standing on a factory floor among industrial machines, cinematic side light, no logos',
      },
      {
        id: 'robot-arm-line',
        searchQuery: 'industrial robot arm assembly line',
        scene:
          'industrial robot arm over an empty assembly line, sparks muted, cinematic factory lighting, no brand marks',
      },
      {
        id: 'warehouse-amr',
        searchQuery: 'warehouse autonomous robot',
        scene:
          'small autonomous warehouse robot in a wide aisle between shelves, soft daylight, no logos or readable labels',
      },
    ],
  },
  {
    category: 'government',
    test: /\b(regulation|congress|law|policy|lawsuit|antitrust|government)\b/,
    scenes: [
      {
        id: 'columns-overcast',
        searchQuery: 'government building columns',
        scene:
          'classical government building with tall stone columns and steps, overcast sky, authoritative editorial photo',
      },
      {
        id: 'capitol-steps',
        searchQuery: 'capitol building steps',
        scene:
          'wide stone steps leading to a classical government building entrance, overcast dramatic sky, no flags with readable text',
      },
    ],
  },
  {
    category: 'ai-lab',
    test: /\b(openai|anthropic|deepmind|model|llm|training)\b/,
    scenes: [
      {
        id: 'gpu-cluster-lab',
        searchQuery: 'ai research laboratory',
        scene:
          'AI research laboratory with GPU clusters and cable trays, cool blue light, scientists blurred in background out of focus, no screens with text',
      },
      {
        id: 'cable-tray-room',
        searchQuery: 'gpu cluster cable trays',
        scene:
          'dense GPU cluster room with overhead cable trays and cool blue light, empty of people, no readable labels on machines',
      },
      {
        id: 'lab-bench-blur',
        searchQuery: 'ai lab workbench soft focus',
        scene:
          'AI lab workbench with hardware parts in soft focus, cool ambient light, scientists blurred far in background, no screens with text',
      },
    ],
  },
  {
    category: 'studio',
    test: /^$/, // matched explicitly for closing; not used via text scan
    scenes: [
      {
        id: 'news-desk',
        searchQuery: 'news studio microphone desk',
        scene:
          'modern broadcast news desk with soft cinematic lighting, empty unmarked monitors turned off, microphone and city skyline bokeh through window',
      },
    ],
  },
];

export function findThemeRule(text: string): VisualThemeRule | undefined {
  return VISUAL_THEME_RULES.find(
    (rule) => rule.category !== 'studio' && rule.test.test(text),
  );
}

export function getThemeScenes(category: string): VisualSceneDef[] {
  return (
    VISUAL_THEME_RULES.find((rule) => rule.category === category)?.scenes ?? []
  );
}
