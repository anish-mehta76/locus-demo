import { beforeAll, describe, expect, it } from 'vitest';
import { cityData, loadCity, placesIn, hoodsOf } from '@/data';
import { whatItIs } from '@/logic/describe';

const CITIES = ['chicago-il', 'new-york-ny', 'denver-co', 'los-angeles-ca', 'bozeman-mt'];
beforeAll(async () => { await Promise.all(CITIES.map(loadCity)); });
const all = () => CITIES.flatMap((c) => cityData(c)!.places);

describe('labels', () => {
  it('leaves out businesses nobody visits on a day out', () => {
    expect(all().filter((p) => /ultrasound|remediation|piano (tuning|service)|funeral home|aquarium service|upholstery/i.test(p.name)).map((p) => p.name)).toEqual([]);
  });
  it('agrees with a name that says what the place is', () => {
    const wrong = (kind: string, name: RegExp) => all().filter((p) => p.kind === kind && !p.fame && name.test(p.name)).map((p) => p.name);
    expect(wrong('records', /\b(guitars|pianos|violins)$/i)).toEqual([]);
    expect(wrong('vintage', /^(?!.*books).* (records|vinyl)$/i)).toEqual([]);
    expect(wrong('dinner', /^[^&+]* pizzeria$/i).filter((n) => !/\b(and|restaurant|italian|grille?|kitchen)\b/i.test(n))).toEqual([]);
    expect(wrong('sushi', /^(?!.*(sushi|poke|izakaya|hibachi)).*\bramen$/i)).toEqual([]);
  });
  it('keeps real places whose names only sound like something else', () => {
    expect(all().some((p) => p.name === 'Academy Records' && p.kind === 'records')).toBe(true);
  });
  it('still counts each neighborhood right', () => {
    for (const c of CITIES) for (const h of hoodsOf(c)) expect(h.count, h.id).toBe(placesIn([h.id]).length);
  });
  it('calls barbecue and ramen what they are', () => {
    const p = all().find((x) => x.kind === 'steak')!;
    expect(whatItIs({ ...p, name: 'Smoky’s BBQ', more: undefined })).toBe('Barbecue place');
    expect(whatItIs({ ...p, name: 'Prime Cut', more: undefined })).toBe('Steakhouse');
    expect(whatItIs({ ...p, kind: 'noodles', name: 'Corner Ramen', more: undefined })).toBe('Ramen shop');
  });
});
