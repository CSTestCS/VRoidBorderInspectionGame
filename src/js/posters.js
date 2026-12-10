// Help posters for the booth walls: what to watch out for, with drawn examples.
import { drawSeal } from './idcard.js';

const W = 600, H = 860;

function frame(title, sub, accent) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#e9e4d6'; g.fillRect(0, 0, W, H);
  // aged paper: faint blotches
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(120,100,60,${Math.random() * 0.04})`; g.beginPath(); g.arc(Math.random() * W, Math.random() * H, 20 + Math.random() * 90, 0, 6.3); g.fill(); }
  g.fillStyle = accent; g.fillRect(0, 0, W, 118);
  g.fillStyle = '#fff'; g.font = 'bold 50px Arial'; g.textAlign = 'center'; g.fillText(title, W / 2, 62);
  g.font = '22px Arial'; g.fillText(sub, W / 2, 98);
  g.strokeStyle = '#2a2a2a'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
  g.fillStyle = '#5a5444'; g.font = 'italic 17px Georgia'; g.fillText('Checkpoint 7 · Haven Civic Health Directive', W / 2, H - 22);
  return { c, g };
}
function caption(g, x, y, head, lines, color = '#1d1d1d', w = 260) {
  g.textAlign = 'center';
  g.fillStyle = color; g.font = 'bold 24px Arial'; g.fillText(head, x, y);
  g.fillStyle = '#3a3a3a'; g.font = '18px Arial';
  lines.forEach((l, i) => g.fillText(l, x, y + 24 + i * 21, w));
}
function eye(g, x, y, sclera, pupilR, iris = '#5a7a3a') {
  g.save();
  g.beginPath(); g.ellipse(x, y, 92, 50, 0, 0, Math.PI * 2); g.fillStyle = sclera; g.fill();
  g.clip();
  // veins on a sick eye
  if (sclera !== '#f6f4ee') { g.strokeStyle = 'rgba(170,40,30,0.55)'; g.lineWidth = 2; for (let k = 0; k < 7; k++) { g.beginPath(); const a = Math.random() * 6.28; g.moveTo(x + Math.cos(a) * 95, y + Math.sin(a) * 52); g.quadraticCurveTo(x + Math.cos(a) * 60 + 8, y + Math.sin(a) * 30, x + Math.cos(a) * 42, y + Math.sin(a) * 26); g.stroke(); } }
  g.beginPath(); g.arc(x, y, 40, 0, Math.PI * 2); g.fillStyle = iris; g.fill();
  g.beginPath(); g.arc(x, y, pupilR, 0, Math.PI * 2); g.fillStyle = '#0b0b0b'; g.fill();
  g.beginPath(); g.arc(x - 13, y - 14, 7, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.85)'; g.fill();
  g.restore();
  g.beginPath(); g.ellipse(x, y, 92, 50, 0, 0, Math.PI * 2); g.strokeStyle = '#3b2a20'; g.lineWidth = 5; g.stroke();
}
function torch(g, x, y) {
  g.fillStyle = '#444'; g.fillRect(x - 28, y - 9, 40, 18); g.fillStyle = '#ffe680'; g.beginPath(); g.moveTo(x + 12, y - 9); g.lineTo(x + 50, y - 26); g.lineTo(x + 50, y + 26); g.lineTo(x + 12, y + 9); g.closePath(); g.globalAlpha = 0.6; g.fill(); g.globalAlpha = 1;
}
function skin(g, x, y, w, h) { g.fillStyle = '#e8b896'; g.beginPath(); g.roundRect(x, y, w, h, 18); g.fill(); g.strokeStyle = '#9a6a50'; g.lineWidth = 2; g.stroke(); }
function mark(g, x, y, ok) {
  g.lineWidth = 7; g.strokeStyle = ok ? '#1f8a3a' : '#c0241c'; g.beginPath();
  if (ok) { g.moveTo(x - 14, y); g.lineTo(x - 3, y + 12); g.lineTo(x + 16, y - 12); } else { g.moveTo(x - 12, y - 12); g.lineTo(x + 12, y + 12); g.moveTo(x + 12, y - 12); g.lineTo(x - 12, y + 12); }
  g.stroke();
}

export function posterEyes() {
  const { c, g } = frame('CHECK THE EYES', 'Zoom in (right mouse). Shine your light.', '#24506e');
  eye(g, 160, 220, '#f6f4ee', 12); mark(g, 270, 170, true);
  caption(g, 160, 305, 'Healthy', ['White sclera.', 'Pupils shrink in light.']);
  eye(g, 440, 220, '#d9cf6a', 18); mark(g, 550, 170, false);
  caption(g, 440, 305, 'Discoloured sclera', ['Yellow / grey whites.', 'Infection: cure ward.'], '#a3261c');
  // fixed pupils: light on, pupil stays wide
  g.textAlign = 'left'; g.fillStyle = '#1d1d1d'; g.font = 'bold 26px Arial'; g.fillText('Unresponsive pupils', 50, 420);
  g.font = '19px Arial'; g.fillStyle = '#3a3a3a'; g.fillText('Shine a flashlight into the eye. A healthy pupil', 50, 450); g.fillText('narrows; an early infection leaves it wide open.', 50, 473);
  eye(g, 160, 590, '#f6f4ee', 10); torch(g, 30, 590); mark(g, 270, 540, true);
  caption(g, 160, 672, 'Narrows in light', []);
  eye(g, 440, 590, '#f6f4ee', 30); torch(g, 310, 590); mark(g, 550, 540, false);
  caption(g, 440, 672, 'Stays wide: infected', [], '#a3261c');
  g.fillStyle = '#24506e'; g.font = 'bold 21px Arial'; g.textAlign = 'center';
  g.fillText('Compare eye colour with the ID portrait too.', W / 2, 760);
  return c;
}

export function posterSkin() {
  const { c, g } = frame('CHECK THE SKIN', 'After undressing. Raise arms, turn them around.', '#6e2a24');
  // bite marks
  skin(g, 40, 150, 250, 170);
  g.fillStyle = 'rgba(170,40,40,0.35)'; g.beginPath(); g.ellipse(165, 235, 78, 50, 0, 0, 6.3); g.fill();
  g.fillStyle = '#7a1e1a';
  for (const s of [-1, 1]) for (let k = 0; k < 7; k++) { const a = (k / 6 - 0.5) * 2.2; g.beginPath(); g.ellipse(165 + Math.sin(a) * 55, 235 + s * (18 + Math.cos(a) * 16), 6, 4, 0, 0, 6.3); g.fill(); }
  caption(g, 165, 350, 'Bite marks', ['Two arcs of tooth marks.', 'Old bites glow under UV.'], '#a3261c');
  // discoloured skin
  skin(g, 310, 150, 250, 170);
  for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(${90 + Math.random() * 30},${110 + Math.random() * 30},${90 + Math.random() * 20},0.45)`; g.beginPath(); g.arc(380 + Math.random() * 110, 190 + Math.random() * 90, 18 + Math.random() * 30, 0, 6.3); g.fill(); }
  caption(g, 435, 350, 'Discoloured skin', ['Grey-green blotches.', 'Infection: cure ward.'], '#a3261c');
  // ticks
  skin(g, 40, 430, 250, 170);
  const tick = (x, y, s) => { g.fillStyle = '#2b1a12'; g.beginPath(); g.ellipse(x, y, 11 * s, 15 * s, 0.4, 0, 6.3); g.fill(); g.beginPath(); g.arc(x + 6 * s, y - 14 * s, 5 * s, 0, 6.3); g.fill(); g.strokeStyle = '#2b1a12'; g.lineWidth = 2; for (let k = 0; k < 4; k++) for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x, y - 6 * s + k * 5 * s); g.lineTo(x + d * 20 * s, y - 10 * s + k * 7 * s); g.stroke(); } };
  tick(120, 500, 1.2); tick(200, 545, 0.9); tick(160, 560, 0.7);
  caption(g, 165, 630, 'Parasite ticks', ['Pull them off BEFORE', 'washing: wet, they burrow.'], '#a3261c');
  // taped package
  skin(g, 310, 430, 250, 170);
  g.fillStyle = '#b89a5a'; g.fillRect(385, 480, 100, 70); g.fillStyle = 'rgba(220,220,200,0.75)'; g.fillRect(370, 492, 130, 14); g.fillRect(370, 524, 130, 14);
  caption(g, 435, 630, 'Taped packages', ['Smuggled goods on the', 'skin. Confiscate.'], '#a3261c');
  g.fillStyle = '#6e2a24'; g.font = 'bold 21px Arial'; g.textAlign = 'center';
  g.fillText('Wash off dirt and blood: marks hide beneath.', W / 2, 740);
  g.fillText('Wounds that are bleeding also stain clothing.', W / 2, 768);
  return c;
}

export function posterSeal() {
  const { c, g } = frame('UV SEAL CHECK', 'Press U while examining a card.', '#3c2a6e');
  const panel = (x, y, seal, head, lines, ok) => {
    g.fillStyle = '#120a24'; g.fillRect(x, y, 250, 220);
    const s2 = document.createElement('canvas'); s2.width = 500; s2.height = 400;
    const q = s2.getContext('2d');
    if (seal !== 'missing') drawSeal(q, 170, 170, 120, seal, 'FCR-4A2-1180-337');
    g.save(); g.filter = 'drop-shadow(0 0 6px #b98cff)'; g.globalAlpha = 0.95;
    g.drawImage(s2, x + 5, y + 5, 250, 200); g.restore();
    g.globalCompositeOperation = 'multiply'; g.fillStyle = '#c9a8ff'; g.fillRect(x, y, 250, 220); g.globalCompositeOperation = 'source-over';
    if (seal === 'missing') { g.fillStyle = '#6a5a8a'; g.font = 'italic 22px Arial'; g.textAlign = 'center'; g.fillText('(nothing glows)', x + 125, y + 115); }
    mark(g, x + 228, y + 24, ok);
    caption(g, x + 125, y + 250, head, lines, ok ? '#1f6a2a' : '#a3261c');
  };
  panel(40, 140, 'valid', 'Genuine', ['Seven-point star,', '"GENUINE" spelled right.'], true);
  panel(310, 140, 'star5', 'Forged: 5 points', ['Count the star\'s points.'], false);
  panel(40, 450, 'misspelled', 'Forged: misspelt', ['Read the ring: "REGISTFY"…'], false);
  panel(310, 450, 'missing', 'Forged: no seal', ['No UV seal at all.'], false);
  g.fillStyle = '#3c2a6e'; g.font = 'bold 20px Arial'; g.textAlign = 'center';
  g.fillText('Also check the number under the seal against', W / 2, 760);
  g.fillText('the card number. Forged cards: hold for interrogation.', W / 2, 786);
  return c;
}

export function posterContamination() {
  const { c, g } = frame('CONTAMINATION', 'Clothing, radiation and what to discard.', '#5c5a1a');
  // radiation trefoil
  const tre = (x, y, r) => { g.fillStyle = '#f2cf2a'; g.beginPath(); g.arc(x, y, r * 1.25, 0, 6.3); g.fill(); g.fillStyle = '#111'; for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * 2.094; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a - 0.52, a + 0.52); g.closePath(); g.fill(); } g.fillStyle = '#f2cf2a'; g.beginPath(); g.arc(x, y, r * 0.3, 0, 6.3); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(x, y, r * 0.2, 0, 6.3); g.fill(); };
  tre(150, 240, 70);
  caption(g, 150, 360, 'Radiation', ['Geiger clicks, scanner', 'glow: cure ward.'], '#a3261c');
  // a shirt with glowing contamination
  const shirt = (x, y, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(x - 60, y - 70); g.lineTo(x - 25, y - 80); g.quadraticCurveTo(x, y - 62, x + 25, y - 80); g.lineTo(x + 60, y - 70); g.lineTo(x + 95, y - 30); g.lineTo(x + 70, y - 10); g.lineTo(x + 55, y - 30); g.lineTo(x + 55, y + 70); g.lineTo(x - 55, y + 70); g.lineTo(x - 55, y - 30); g.lineTo(x - 70, y - 10); g.lineTo(x - 95, y - 30); g.closePath(); g.fill(); g.strokeStyle = '#333'; g.lineWidth = 2; g.stroke(); };
  shirt(440, 250, '#8aa0b8');
  g.save(); g.filter = 'blur(6px)'; g.fillStyle = 'rgba(120,255,90,0.8)'; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(410 + Math.random() * 70, 220 + Math.random() * 80, 12 + Math.random() * 14, 0, 6.3); g.fill(); } g.restore();
  caption(g, 440, 360, 'Contaminated clothing', ['Glows under UV or', 'the scanner: burn it.'], '#a3261c');
  // bloodied, torn shirt
  shirt(150, 560, '#c8c2b0');
  g.fillStyle = '#e9e4d6'; g.beginPath(); g.moveTo(130, 520); g.lineTo(165, 540); g.lineTo(140, 556); g.lineTo(170, 575); g.lineTo(125, 570); g.closePath(); g.fill();
  g.fillStyle = 'rgba(120,10,10,0.75)'; for (let i = 0; i < 10; i++) { g.beginPath(); g.arc(120 + Math.random() * 60, 520 + Math.random() * 70, 4 + Math.random() * 12, 0, 6.3); g.fill(); }
  caption(g, 150, 670, 'Bloodied clothing', ['Discard per procedure.', 'Look at the edges of tears.'], '#a3261c');
  // ok: clean but worn
  shirt(440, 560, '#a8b89a');
  mark(g, 520, 480, true);
  caption(g, 440, 670, 'Dirty but clean', ['Mud and dust wash out:', 'send it through the washer.'], '#1f6a2a');
  g.fillStyle = '#5c5a1a'; g.font = 'bold 20px Arial'; g.textAlign = 'center';
  g.fillText('When unsure: check under UV and the scanner.', W / 2, 770);
  return c;
}

export const POSTERS = [posterEyes, posterSkin, posterSeal, posterContamination];
