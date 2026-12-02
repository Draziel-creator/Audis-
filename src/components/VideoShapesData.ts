import React from 'react';

export type ShapeCategory = 'all' | 'geo' | 'love' | 'stars' | 'nature' | 'fun';

export interface VideoShapeDef {
  id: string;
  name: string;
  category: Exclude<ShapeCategory, 'all'>;
  path: string;
}

function regularPolygonPath(sides: number, rx = 46, ry = 46, offsetDeg = -90): string {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const rad = ((offsetDeg + (360 / sides) * i) * Math.PI) / 180;
    const x = 50 + rx * Math.cos(rad);
    const y = 50 + ry * Math.sin(rad);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return `${pts.join(' ')} Z`;
}

function starPath(points: number, outerR = 46, innerR = 20, offsetDeg = -90): string {
  const pts: string[] = [];
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const rad = ((offsetDeg + (360 / total) * i) * Math.PI) / 180;
    const x = 50 + r * Math.cos(rad);
    const y = 50 + r * Math.sin(rad);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return `${pts.join(' ')} Z`;
}

function flowerPath(petals: number, outerR = 46, innerR = 23): string {
  const segs: string[] = [];
  for (let i = 0; i < petals; i++) {
    const a1 = ((-90 + (360 / petals) * i) * Math.PI) / 180;
    const aMid = ((-90 + (360 / petals) * (i + 0.5)) * Math.PI) / 180;
    const a2 = ((-90 + (360 / petals) * (i + 1)) * Math.PI) / 180;
    const x1 = 50 + innerR * Math.cos(a1);
    const y1 = 50 + innerR * Math.sin(a1);
    const cx = 50 + outerR * 1.18 * Math.cos(aMid);
    const cy = 50 + outerR * 1.18 * Math.sin(aMid);
    const x2 = 50 + innerR * Math.cos(a2);
    const y2 = 50 + innerR * Math.sin(a2);
    if (i === 0) segs.push(`M${x1.toFixed(2)},${y1.toFixed(2)}`);
    segs.push(`Q${cx.toFixed(2)},${cy.toFixed(2)} ${x2.toFixed(2)},${y2.toFixed(2)}`);
  }
  return `${segs.join(' ')} Z`;
}

function roundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h / 2);
  return `M${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h - rr} Q${x + w},${y + h} ${x + w - rr},${y + h} H${x + rr} Q${x},${y + h} ${x},${y + h - rr} V${y + rr} Q${x},${y} ${x + rr},${y} Z`;
}

function gearPath(teeth: number, outerR = 46, midR = 36): string {
  const pts: string[] = [];
  const steps = teeth * 4;
  for (let i = 0; i < steps; i++) {
    const r = i % 4 === 1 || i % 4 === 2 ? outerR : midR;
    const rad = ((-90 + (360 / steps) * i) * Math.PI) / 180;
    const x = 50 + r * Math.cos(rad);
    const y = 50 + r * Math.sin(rad);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return `${pts.join(' ')} Z`;
}

export const VIDEO_SHAPES: VideoShapeDef[] = [
  // 1-25: Cœurs & Amour / Classiques prioritaires
  {
    id: 'heart',
    name: 'Cœur Love',
    category: 'love',
    path: 'M50,88 C22,68 5,50 5,30 C5,15 17,6 30,6 C40,6 47,12 50,19 C53,12 60,6 70,6 C83,6 95,15 95,30 C95,50 78,68 50,88 Z'
  },
  {
    id: 'circle',
    name: 'Cercle',
    category: 'geo',
    path: 'M50,4 A46,46 0 1,1 49.9,4 Z'
  },
  {
    id: 'square',
    name: 'Carré',
    category: 'geo',
    path: 'M6,6 H94 V94 H6 Z'
  },
  {
    id: 'rounded_square',
    name: 'Carré Doux',
    category: 'geo',
    path: roundedRectPath(6, 6, 88, 88, 22)
  },
  {
    id: 'rectangle_h',
    name: 'Rectangle',
    category: 'geo',
    path: roundedRectPath(4, 18, 92, 64, 10)
  },
  {
    id: 'rectangle_v',
    name: 'Portrait',
    category: 'geo',
    path: roundedRectPath(18, 4, 64, 92, 12)
  },
  {
    id: 'triangle',
    name: 'Triangle',
    category: 'geo',
    path: regularPolygonPath(3, 47, 47, -90)
  },
  {
    id: 'diamond',
    name: 'Losange',
    category: 'geo',
    path: 'M50,4 L96,50 L50,96 L4,50 Z'
  },
  {
    id: 'diagonal_slash',
    name: 'Diagonale /',
    category: 'geo',
    path: 'M26,6 H94 L74,94 H6 Z'
  },
  {
    id: 'star5',
    name: 'Étoile',
    category: 'stars',
    path: starPath(5, 47, 20)
  },
  {
    id: 'hexagon',
    name: 'Hexagone',
    category: 'geo',
    path: regularPolygonPath(6, 46, 46, -90)
  },
  {
    id: 'drop',
    name: 'Goutte',
    category: 'nature',
    path: 'M50,4 C50,4 88,45 88,65 A38,32 0 1,1 12,65 C12,45 50,4 50,4 Z'
  },
  {
    id: 'cloud',
    name: 'Nuage',
    category: 'nature',
    path: 'M24,80 H78 A18,18 0 0,0 82,45 A24,24 0 0,0 38,24 A22,22 0 0,0 16,44 A18,18 0 0,0 24,80 Z'
  },
  {
    id: 'squircle',
    name: 'Squircle',
    category: 'geo',
    path: 'M50,5 C83,5 95,17 95,50 C95,83 83,95 50,95 C17,95 5,83 5,50 C5,17 17,5 50,5 Z'
  },
  {
    id: 'oval_h',
    name: 'Ovale',
    category: 'geo',
    path: 'M50,15 A46,35 0 1,1 49.9,15 Z'
  },
  {
    id: 'oval_v',
    name: 'Ovale Vert.',
    category: 'geo',
    path: 'M50,4 A34,46 0 1,1 49.9,4 Z'
  },
  {
    id: 'triangle_down',
    name: 'Triangle Bas',
    category: 'geo',
    path: regularPolygonPath(3, 47, 47, 90)
  },
  {
    id: 'triangle_right',
    name: 'Triangle Droit',
    category: 'geo',
    path: regularPolygonPath(3, 47, 47, 0)
  },
  {
    id: 'triangle_left',
    name: 'Triangle Gauche',
    category: 'geo',
    path: regularPolygonPath(3, 47, 47, 180)
  },
  {
    id: 'diagonal_back',
    name: 'Diagonale \\',
    category: 'geo',
    path: 'M6,6 H74 L94,94 H26 Z'
  },
  {
    id: 'diagonal_ribbon',
    name: 'Bande Diag.',
    category: 'geo',
    path: 'M4,66 L66,4 L96,34 L34,96 Z'
  },
  {
    id: 'diagonal_ribbon_rev',
    name: 'Bande Diag. 2',
    category: 'geo',
    path: 'M34,4 L96,66 L66,96 L4,34 Z'
  },
  {
    id: 'trapezoid',
    name: 'Trapèze',
    category: 'geo',
    path: 'M22,12 H78 L95,88 H5 Z'
  },
  {
    id: 'trapezoid_inv',
    name: 'Trapèze Inv.',
    category: 'geo',
    path: 'M5,12 H95 L78,88 H22 Z'
  },
  {
    id: 'pentagon',
    name: 'Pentagone',
    category: 'geo',
    path: regularPolygonPath(5, 46, 46, -90)
  },

  // 26-50: Polygones, Étoiles & Amour
  {
    id: 'hexagon_flat',
    name: 'Hexagone Plat',
    category: 'geo',
    path: regularPolygonPath(6, 46, 46, 0)
  },
  {
    id: 'heptagon',
    name: 'Heptagone',
    category: 'geo',
    path: regularPolygonPath(7, 46, 46, -90)
  },
  {
    id: 'octagon',
    name: 'Octogone',
    category: 'geo',
    path: regularPolygonPath(8, 46, 46, -67.5)
  },
  {
    id: 'nonagon',
    name: 'Ennéagone',
    category: 'geo',
    path: regularPolygonPath(9, 46, 46, -90)
  },
  {
    id: 'decagon',
    name: 'Décagone',
    category: 'geo',
    path: regularPolygonPath(10, 46, 46, -90)
  },
  {
    id: 'dodecagon',
    name: 'Dodécagone',
    category: 'geo',
    path: regularPolygonPath(12, 46, 46, -90)
  },
  {
    id: 'stadium',
    name: 'Pilule Horiz.',
    category: 'geo',
    path: roundedRectPath(4, 22, 92, 56, 28)
  },
  {
    id: 'pill_v',
    name: 'Pilule Vert.',
    category: 'geo',
    path: roundedRectPath(22, 4, 56, 92, 28)
  },
  {
    id: 'kite',
    name: 'Cerf-Volant',
    category: 'geo',
    path: 'M50,4 L86,38 L50,96 L14,38 Z'
  },
  {
    id: 'rhombus_tall',
    name: 'Diamant Fin',
    category: 'geo',
    path: 'M50,4 L78,50 L50,96 L22,50 Z'
  },
  {
    id: 'heart_wide',
    name: 'Grand Cœur',
    category: 'love',
    path: 'M50,92 C14,68 4,48 4,28 C4,12 18,4 32,4 C42,4 48,10 50,17 C52,10 58,4 68,4 C82,4 96,12 96,28 C96,48 86,68 50,92 Z'
  },
  {
    id: 'heart_tall',
    name: 'Cœur Élancé',
    category: 'love',
    path: 'M50,95 C26,72 14,52 14,32 C14,16 25,6 36,6 C43,6 48,12 50,20 C52,12 57,6 64,6 C75,6 86,16 86,32 C86,52 74,72 50,95 Z'
  },
  {
    id: 'heart_tilted',
    name: 'Cœur Penché',
    category: 'love',
    path: 'M42,88 C18,62 6,42 12,24 C17,10 31,6 42,12 C47,15 50,20 51,24 C56,16 64,12 74,15 C87,19 93,33 88,48 C81,66 61,77 42,88 Z'
  },
  {
    id: 'heart_shield',
    name: 'Cœur Blason',
    category: 'love',
    path: 'M50,94 C20,80 10,58 10,30 C10,14 22,6 34,6 C42,6 47,12 50,18 C53,12 58,6 66,6 C78,6 90,14 90,30 C90,58 80,80 50,94 Z'
  },
  {
    id: 'kiss_lips',
    name: 'Lèvres Love',
    category: 'love',
    path: 'M6,50 C18,30 34,26 44,34 C48,37 52,37 56,34 C66,26 82,30 94,50 C80,72 64,78 50,78 C36,78 20,72 6,50 Z'
  },
  {
    id: 'love_badge',
    name: 'Médaillon Love',
    category: 'love',
    path: 'M50,6 L62,14 L76,12 L82,25 L94,32 L90,46 L96,58 L86,69 L84,83 L70,86 L58,95 L50,89 L42,95 L30,86 L16,83 L14,69 L4,58 L10,46 L6,32 L18,25 L24,12 L38,14 Z'
  },
  {
    id: 'double_arch_heart',
    name: 'Double Arche',
    category: 'love',
    path: 'M10,88 V34 A20,20 0 0,1 50,34 A20,20 0 0,1 90,34 V88 Z'
  },
  {
    id: 'infinity_pill',
    name: 'Infini Soft',
    category: 'love',
    path: 'M28,22 C40,22 47,32 50,38 C53,32 60,22 72,22 A24,28 0 1,1 72,78 C60,78 53,68 50,62 C47,68 40,78 28,78 A24,28 0 1,1 28,22 Z'
  },
  {
    id: 'star4',
    name: 'Étoile 4 Br.',
    category: 'stars',
    path: starPath(4, 47, 17)
  },
  {
    id: 'star6',
    name: 'Étoile 6 Br.',
    category: 'stars',
    path: starPath(6, 47, 23)
  },
  {
    id: 'star7',
    name: 'Étoile 7 Br.',
    category: 'stars',
    path: starPath(7, 47, 25)
  },
  {
    id: 'star8',
    name: 'Étoile 8 Br.',
    category: 'stars',
    path: starPath(8, 47, 26)
  },
  {
    id: 'star10',
    name: 'Étoile 10 Br.',
    category: 'stars',
    path: starPath(10, 47, 29)
  },
  {
    id: 'star12',
    name: 'Étoile 12 Br.',
    category: 'stars',
    path: starPath(12, 47, 31)
  },
  {
    id: 'sparkle',
    name: 'Étincelle',
    category: 'stars',
    path: 'M50,4 Q54,46 96,50 Q54,54 50,96 Q46,54 4,50 Q46,46 50,4 Z'
  },

  // 51-75: Éclats, Fleurs & Nature
  {
    id: 'sunburst',
    name: 'Soleil Éclat',
    category: 'stars',
    path: starPath(16, 47, 34)
  },
  {
    id: 'burst20',
    name: 'Éclat 20',
    category: 'stars',
    path: starPath(20, 47, 36)
  },
  {
    id: 'explosion',
    name: 'Explosion',
    category: 'stars',
    path: 'M50,4 L60,24 L82,12 L74,34 L96,42 L78,56 L92,78 L68,74 L64,96 L48,78 L30,94 L32,70 L8,74 L22,52 L4,40 L26,32 L18,10 L40,22 Z'
  },
  {
    id: 'flower4',
    name: 'Fleur 4 Pét.',
    category: 'stars',
    path: flowerPath(4, 46, 22)
  },
  {
    id: 'flower5',
    name: 'Fleur 5 Pét.',
    category: 'stars',
    path: flowerPath(5, 46, 25)
  },
  {
    id: 'flower6',
    name: 'Fleur 6 Pét.',
    category: 'stars',
    path: flowerPath(6, 46, 27)
  },
  {
    id: 'flower8',
    name: 'Fleur 8 Pét.',
    category: 'stars',
    path: flowerPath(8, 46, 30)
  },
  {
    id: 'flower10',
    name: 'Marguerite',
    category: 'stars',
    path: flowerPath(10, 46, 32)
  },
  {
    id: 'flower12',
    name: 'Tournesol',
    category: 'stars',
    path: flowerPath(12, 46, 34)
  },
  {
    id: 'star_fat',
    name: 'Étoile Douce',
    category: 'stars',
    path: starPath(5, 46, 29)
  },
  {
    id: 'teardrop_inv',
    name: 'Goutte Inv.',
    category: 'nature',
    path: 'M50,96 C50,96 88,55 88,35 A38,32 0 1,0 12,35 C12,55 50,96 50,96 Z'
  },
  {
    id: 'leaf',
    name: 'Feuille',
    category: 'nature',
    path: 'M88,12 C42,8 10,36 12,88 C64,90 92,58 88,12 Z'
  },
  {
    id: 'leaf_v',
    name: 'Feuille Droite',
    category: 'nature',
    path: 'M50,4 C78,24 88,54 50,96 C12,54 22,24 50,4 Z'
  },
  {
    id: 'crescent',
    name: 'Croissant Lune',
    category: 'nature',
    path: 'M66,10 A42,42 0 1,0 66,90 A32,38 0 1,1 66,10 Z'
  },
  {
    id: 'moon_half',
    name: 'Demi-Lune',
    category: 'nature',
    path: 'M30,6 A44,44 0 0,1 30,94 Z'
  },
  {
    id: 'flame',
    name: 'Flamme',
    category: 'nature',
    path: 'M54,4 C66,24 88,40 84,66 C81,84 67,95 50,95 C31,95 16,82 16,62 C16,44 30,30 38,16 C40,26 46,28 54,4 Z'
  },
  {
    id: 'wave',
    name: 'Vague',
    category: 'nature',
    path: 'M4,34 Q26,12 50,34 T96,34 V78 Q74,98 50,78 T4,78 Z'
  },
  {
    id: 'mountain',
    name: 'Montagne',
    category: 'nature',
    path: 'M4,86 L34,26 L54,58 L72,18 L96,86 Z'
  },
  {
    id: 'apple',
    name: 'Pomme',
    category: 'nature',
    path: 'M50,24 C34,12 10,20 10,48 C10,76 28,94 42,92 C47,91 50,89 50,89 C50,89 53,91 58,92 C72,94 90,76 90,48 C90,20 66,12 50,24 Z'
  },
  {
    id: 'butterfly',
    name: 'Papillon',
    category: 'nature',
    path: 'M50,36 C36,8 6,12 8,38 C10,54 24,58 34,58 C18,64 14,84 30,90 C42,94 48,80 50,70 C52,80 58,94 70,90 C86,84 82,64 66,58 C76,58 90,54 92,38 C94,12 64,8 50,36 Z'
  },
  {
    id: 'clover3',
    name: 'Trèfle 3',
    category: 'nature',
    path: 'M50,6 A22,22 0 0,1 66,42 A22,22 0 1,1 54,82 L54,95 H46 L46,82 A22,22 0 1,1 34,42 A22,22 0 0,1 50,6 Z'
  },
  {
    id: 'clover4',
    name: 'Trèfle 4',
    category: 'nature',
    path: 'M50,28 A18,18 0 1,1 72,50 A18,18 0 1,1 50,72 A18,18 0 1,1 28,50 A18,18 0 1,1 50,28 Z'
  },
  {
    id: 'mushroom',
    name: 'Champignon',
    category: 'nature',
    path: 'M10,54 A40,40 0 0,1 90,54 H66 V88 Q66,94 58,94 H42 Q34,94 34,88 V54 Z'
  },
  {
    id: 'shell',
    name: 'Coquillage',
    category: 'nature',
    path: 'M50,10 C78,10 94,30 92,56 C90,74 74,84 62,90 H38 C26,84 10,74 8,56 C6,30 22,10 50,10 Z'
  },
  {
    id: 'cactus',
    name: 'Cactus',
    category: 'nature',
    path: 'M40,94 V56 H22 Q12,56 12,44 V32 A8,8 0 0,1 28,32 V42 H40 V16 A10,10 0 0,1 60,16 V48 H72 V26 A8,8 0 0,1 88,26 V52 Q88,62 76,62 H60 V94 Z'
  },

  // 76-100: Symboles, Badges & Fun
  {
    id: 'speech_bubble',
    name: 'Bulle Chat',
    category: 'fun',
    path: 'M16,12 H84 Q94,12 94,22 V66 Q94,76 84,76 H40 L18,92 L22,76 H16 Q6,76 6,66 V22 Q6,12 16,12 Z'
  },
  {
    id: 'speech_round',
    name: 'Bulle Ovale',
    category: 'fun',
    path: 'M50,10 A44,34 0 1,1 22,72 L10,90 L36,78 A44,34 0 0,1 50,10 Z'
  },
  {
    id: 'shield',
    name: 'Bouclier',
    category: 'fun',
    path: 'M50,4 L88,18 V48 C88,72 68,88 50,96 C32,88 12,72 12,48 V18 Z'
  },
  {
    id: 'crown',
    name: 'Couronne',
    category: 'fun',
    path: 'M8,84 L12,26 L34,50 L50,18 L66,50 L88,26 L92,84 Z'
  },
  {
    id: 'badge_verified',
    name: 'Badge Certifié',
    category: 'fun',
    path: 'M50,4 L61,12 L75,9 L80,22 L93,28 L90,42 L97,53 L88,64 L89,78 L75,83 L67,95 L53,91 L41,96 L31,85 L17,84 L15,70 L4,60 L10,47 L5,34 L17,25 L20,11 L34,13 Z'
  },
  {
    id: 'cross',
    name: 'Croix',
    category: 'fun',
    path: 'M34,6 H66 V34 H94 V66 H66 V94 H34 V66 H6 V34 H34 Z'
  },
  {
    id: 'plus_soft',
    name: 'Plus Doux',
    category: 'fun',
    path: 'M38,6 H62 Q68,6 68,12 V32 H88 Q94,32 94,38 V62 Q94,68 88,68 H68 V88 Q68,94 62,94 H38 Q32,94 32,88 V68 H12 Q6,68 6,62 V38 Q6,32 12,32 H32 V12 Q32,6 38,6 Z'
  },
  {
    id: 'arrow_up',
    name: 'Flèche Haut',
    category: 'fun',
    path: 'M50,4 L94,48 H70 V94 H30 V48 H6 Z'
  },
  {
    id: 'arrow_right',
    name: 'Flèche Droite',
    category: 'fun',
    path: 'M96,50 L52,94 V70 H6 V30 H52 V6 Z'
  },
  {
    id: 'arrow_down',
    name: 'Flèche Bas',
    category: 'fun',
    path: 'M50,96 L6,52 H30 V6 H70 V52 H94 Z'
  },
  {
    id: 'arrow_left',
    name: 'Flèche Gauche',
    category: 'fun',
    path: 'M4,50 L48,6 V30 H94 V70 H48 V94 Z'
  },
  {
    id: 'chevron_right',
    name: 'Chevron',
    category: 'fun',
    path: 'M12,12 H54 L88,50 L54,88 H12 L46,50 Z'
  },
  {
    id: 'ribbon_tag',
    name: 'Étiquette',
    category: 'fun',
    path: 'M8,20 H66 L94,50 L66,80 H8 Z'
  },
  {
    id: 'bookmark',
    name: 'Signet',
    category: 'fun',
    path: 'M18,6 H82 V94 L50,74 L18,94 Z'
  },
  {
    id: 'ticket',
    name: 'Ticket',
    category: 'fun',
    path: 'M6,22 H94 V40 A10,10 0 0,0 94,60 V78 H6 V60 A10,10 0 0,0 6,40 Z'
  },
  {
    id: 'keyhole',
    name: 'Serrure',
    category: 'fun',
    path: 'M50,6 A28,28 0 0,1 66,58 L74,94 H26 L34,58 A28,28 0 0,1 50,6 Z'
  },
  {
    id: 'bell',
    name: 'Cloche',
    category: 'fun',
    path: 'M50,8 A26,26 0 0,1 76,34 V62 L88,76 H12 L24,62 V34 A26,26 0 0,1 50,8 Z M38,80 H62 A12,12 0 0,1 38,80 Z'
  },
  {
    id: 'bolt',
    name: 'Éclair',
    category: 'fun',
    path: 'M58,4 L18,54 H46 L38,96 L82,42 H54 Z'
  },
  {
    id: 'arch',
    name: 'Arche',
    category: 'fun',
    path: 'M12,94 V46 A38,40 0 0,1 88,46 V94 Z'
  },
  {
    id: 'hourglass',
    name: 'Sablier',
    category: 'fun',
    path: 'M12,8 H88 L58,50 L88,92 H12 L42,50 Z'
  },
  {
    id: 'eye',
    name: 'Œil',
    category: 'fun',
    path: 'M4,50 C20,20 36,16 50,16 C64,16 80,20 96,50 C80,80 64,84 50,84 C36,84 20,80 4,50 Z'
  },
  {
    id: 'gem',
    name: 'Diamant Gem',
    category: 'fun',
    path: 'M22,12 H78 L96,38 L50,92 L4,38 Z'
  },
  {
    id: 'cat',
    name: 'Chat',
    category: 'fun',
    path: 'M16,8 L36,28 Q50,24 64,28 L84,8 L88,44 C92,68 74,92 50,92 C26,92 8,68 12,44 Z'
  },
  {
    id: 'bear',
    name: 'Ours',
    category: 'fun',
    path: 'M24,10 A14,14 0 0,1 38,24 Q50,21 62,24 A14,14 0 1,1 84,36 C89,52 84,90 50,90 C16,90 11,52 16,36 A14,14 0 0,1 24,10 Z'
  },
  {
    id: 'gear',
    name: 'Engrenage',
    category: 'fun',
    path: gearPath(8, 47, 36)
  }
];

export function getShapeById(shapeId?: string): VideoShapeDef | null {
  if (!shapeId) return null;
  return VIDEO_SHAPES.find((s) => s.id === shapeId) || null;
}

export function buildShapeSvgDataUri(path: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${path}" fill="white"/></svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

export function getShapeMaskStyle(shapeId?: string): React.CSSProperties {
  const def = getShapeById(shapeId);
  if (!def) return {};
  const uri = buildShapeSvgDataUri(def.path);
  return {
    WebkitMaskImage: uri,
    maskImage: uri,
    WebkitMaskSize: '100% 100%',
    maskSize: '100% 100%',
    WebkitMaskRepeat: 'no-repeat',
    maskRepeat: 'no-repeat',
    WebkitMaskPosition: 'center',
    maskPosition: 'center'
  };
}
