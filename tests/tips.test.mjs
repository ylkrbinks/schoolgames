// Turbo : bulles d'aide (audit #14) et noms des touches selon le clavier.
import { createTips, createKeyNames, TIPS, TIP_TIME } from '../public/js/games/course/tips.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  ÉCHEC ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

console.log('1. Bulles');
{
  const st = mem();
  const tp = createTips(st);
  tp.want('drift');
  ok(tp.step(0.016) === 'drift', 'premier virage serré : la bulle sort');
  tp.want('drift');
  let n = 0; while (tp.step(0.1)) n++;
  ok(Math.abs(n * 0.1 - TIP_TIME) < 0.2, `elle reste ${TIP_TIME} s`);
  tp.want('drift');
  ok(tp.step(0.016) === null, 'une seule fois');
  tp.learned('boost');
  tp.want('boost');
  ok(tp.step(0.016) === null, 'déjà fait par le joueur : pas de bulle');
  const again = createTips(st);
  again.want('drift'); again.want('item');
  ok(again.step(0.016) === 'item', 'retenu d\'une course à l\'autre (seul « objet » sort)');
  tp.want('item');
}
console.log('2. Noms des touches');
{
  const fr = createKeyNames({ language: 'fr-FR' });
  ok(fr.name('KeyW') === 'Z' && fr.name('KeyA') === 'Q' && fr.name('Space') === 'Espace' && fr.name('ShiftLeft') === 'Maj', 'navigateur en français : AZERTY deviné (Z, Q, Espace, Maj)');
  const en = createKeyNames({ language: 'en-US' });
  ok(en.name('KeyW') === 'W' && en.name('KeyA') === 'A', 'navigateur en anglais : QWERTY (W, A)');
  const lay = createKeyNames({ language: 'en-US', keyboard: { getLayoutMap: async () => new Map([['KeyW', 'z'], ['KeyA', 'q']]) } });
  await lay.load();
  ok(lay.name('KeyW') === 'Z' && lay.name('KeyA') === 'Q', 'disposition lue (getLayoutMap) : elle gagne sur la langue');
  const deny = createKeyNames({ language: 'fr', keyboard: { getLayoutMap: async () => { throw new Error('SecurityError'); } } });
  ok((await deny.load()) === false && deny.name('KeyW') === 'Z', 'refusée : on garde la supposition');
  ok(TIPS.drift(fr.name).includes('Espace') && TIPS.boost(fr.name).includes('Maj'), 'les bulles citent les vraies touches');
}
console.log(fails ? `\n${fails} vérification(s) en échec` : '\nBulles d\'aide : tout est bon');
process.exit(fails ? 1 : 0);
