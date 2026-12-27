import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { PropArt } from './components/UI/scenes/prop-art';
import { vesselPiece } from './components/UI/scenes/food-pieces';

describe('023/T-030 the vessels of a drink', () => {
  test('draws the glass, the shaker with its lid, and the bowl, in 3D and flat', () => {
    const height = (kind: 'glass' | 'shaker' | 'bowl') => new THREE.Box3()
      .setFromObject(vesselPiece({ kind, tone: '#c98f3a' })).getSize(new THREE.Vector3()).y;
    expect(height('shaker')).toBeGreaterThan(height('glass'));
    expect(height('glass')).toBeGreaterThan(height('bowl'));
    const flat = (kind: 'glass' | 'shaker') => renderToStaticMarkup(createElement(PropArt, {
      prop: {
        kind: 'plate',
        color: '#7ddc5a',
        protein: 0.8,
        carbohydrate: 0.1,
        fat: 0,
        food: { kind, tone: '#c98f3a' },
        labels: {
          protein: ['Proteína', '80 g'], carbohydrate: ['Carbo', '10 g'], fat: ['Gordura', '0 g'],
        },
      },
    }));
    expect(flat('glass')).toContain('80 g');
    expect(flat('glass')).not.toContain('<ellipse cx="50" cy="104"');
    expect(flat('shaker').length).toBeGreaterThan(flat('glass').length);
  });
});
