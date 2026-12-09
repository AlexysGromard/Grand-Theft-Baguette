import { describe, expect, it } from 'vitest';
import { nearestPlace, searchPlaces } from '../src/ui/placeSearch.js';

const PLACES = [
  { cat: 'boulangerie', type: 'Boulangerie', label: 'Boulangerie « Chez Josiane »', x: 900, y: 0 },
  { cat: 'boulangerie', type: 'Boulangerie', label: 'Boulangerie « Pain d’Alésia »', x: 100, y: 0 },
  { cat: 'pharmacie', type: 'Pharmacie', label: 'Pharmacie de la Gare', x: 50, y: 0 },
  { cat: 'banque', type: 'Banque et Bourse', label: 'Crédit Agricolo', x: 10, y: 0 },
];

describe('recherche de lieux', () => {
  it('ignore les accents et les majuscules, les plus proches en premier', () => {
    expect(searchPlaces(PLACES, 'BOULANG', 0, 0).map((r) => r.p.label)).toEqual([
      'Boulangerie « Pain d’Alésia »',
      'Boulangerie « Chez Josiane »',
    ]);
    expect(searchPlaces(PLACES, 'alesia', 0, 0)).toHaveLength(1);
    expect(searchPlaces(PLACES, 'crédit', 0, 0)[0].p.cat).toBe('banque');
  });

  it('cherche aussi par type, et demande tous les mots', () => {
    expect(searchPlaces(PLACES, 'bourse', 0, 0)[0].p.label).toBe('Crédit Agricolo');
    expect(searchPlaces(PLACES, 'pharmacie gare', 0, 0)).toHaveLength(1);
    expect(searchPlaces(PLACES, 'pharmacie josiane', 0, 0)).toHaveLength(0);
  });

  it('ne renvoie rien pour une recherche vide et limite le nombre de résultats', () => {
    expect(searchPlaces(PLACES, '  « ', 0, 0)).toEqual([]);
    expect(searchPlaces(PLACES, 'e', 0, 0, 2)).toHaveLength(2);
  });

  it('trouve le lieu le plus proche d’une catégorie', () => {
    expect(nearestPlace(PLACES, ['boulangerie'], 1000, 0).p.label).toBe('Boulangerie « Chez Josiane »');
    expect(nearestPlace(PLACES, ['boulangerie'], 0, 0).d).toBe(100);
    expect(nearestPlace(PLACES, ['casino'], 0, 0)).toBeNull();
  });
});
