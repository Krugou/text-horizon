export interface Line {
  text: string;
  /** Quieter trailing note, such as the repository. */
  note?: string;
}

const CURATED = [
  'Begin with the smallest true thing.',
  'Leave the room a little quieter than you found it.',
  'One window open is enough.',
  'The work will still be here after a walk.',
  'Name it well and half of it is done.',
  'Slow is a speed.',
  'What can be removed today?',
  'Read it once more before you change it.',
  'Rest is part of the build.',
  'Nothing on this screen is urgent.',
  'Make it work. Then make it obvious.',
  'Finish one line.',
  'A clear question is a kind of progress.',
  'Look at something far away for a minute.',
  'Keep the part that surprised you.',
  'Small steps leave readable tracks.',
  'Most doors open inward.',
  'The simple version was right.',
  'Drink some water.',
  'Good tools disappear in the hand.',
  'Write it down, then let it go.',
  'You can stop here and still be on time.',
  'Less, but on purpose.',
  'Weather passes. So do deadlines.',
  'Ask what it is for.',
  'Today only has to be today.',
  'Let the silence finish its sentence.',
  'An empty line is also part of the text.',
  'Notice what already works.',
  'The horizon moves when you do.',
];

/** The user's own lines if there are any, otherwise the curated ones. */
export function fallbackLines(custom: string): Line[] {
  const own = custom
    .split(/[|\n]/)
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return (own.length ? own : CURATED).map((text) => ({ text }));
}
