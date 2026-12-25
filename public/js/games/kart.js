// Turbo (Ponpoko Kart) : le jeu tourne dans son propre cadre (public/ponpoko/), ce fichier le relie au site.
// Le cadre isole ses styles, ses touches et sa carte graphique : le retirer suffit à tout arrêter.
export default {
  mount(root, api) {
    const cadre = document.createElement('iframe');
    cadre.src = 'ponpoko/index.html';
    cadre.title = 'Turbo';
    cadre.allow = 'autoplay; fullscreen; gamepad';
    cadre.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
    document.documentElement.classList.add('turbo-on'); // cache la barre du site : Échap ouvre la pause du jeu
    let jeu = null;
    let attente = [];
    cadre.onload = () => {
      jeu = cadre.contentWindow.monterKart({
        moi: api.me,
        envoyer: api.send,
        quitter: () => document.getElementById('btn-quit-game').click(),
        // le clic se fait dans le cadre, mais c'est toute la page qui passe en plein écran (écran de fin compris)
        pleinEcran: () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {}); },
      });
      for (const d of attente) jeu.message(d);
      attente = null;
      cadre.focus();
    };
    root.append(cadre);
    return {
      keepOnEnd: true, // la course continue derrière l'écran de fin
      onMessage(d) { if (jeu) jeu.message(d); else attente.push(d); },
      ended() { cadre.style.pointerEvents = 'none'; window.focus(); jeu?.fini(); },
      unmount() { document.documentElement.classList.remove('turbo-on'); cadre.remove(); },
    };
  },
};
