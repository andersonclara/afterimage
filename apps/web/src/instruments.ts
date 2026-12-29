import vocabulary from './instruments.json' with { type: 'json' };

export const taxonomyVersion = vocabulary.version;
export const dimensions = Object.keys(vocabulary.dimensions).sort();
export function instrument(dimension:string, label:string) {
  if (!dimensions.includes(dimension)) return null;
  const values = vocabulary.dimensions[dimension as keyof typeof vocabulary.dimensions];
  return values.includes(label) ? (dimension+'.'+label.replaceAll(' ', '_')).toUpperCase() : null;
}
