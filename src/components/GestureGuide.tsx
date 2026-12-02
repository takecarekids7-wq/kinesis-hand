export function GestureGuide() {
  const steps = [
    {
      index: '01.',
      title: 'Postures de la main (5 doigts)',
      description:
        'Le système analyse l’extension des 5 doigts sur les 21 repères anatomiques pour identifier instantanément : Main ouverte, Poing fermé, Pincement (seuil min), Pointage, Signe V et Pouce levé.',
    },
    {
      index: '02.',
      title: 'Mouvements cinétiques & trajectoires',
      description:
        'Un glissement rapide déclenche un Balayage (gauche, droite, haut, bas), une trajectoire courbe identifie une Rotation circulaire, des allers-retours détectent une Salutation et un pincement bref produit un Clic.',
    },
    {
      index: '03.',
      title: 'Caméra en direct ou simulateur virtuel',
      description:
        'Activez la webcam pour une détection locale via MediaPipe ou utilisez les boutons de simulation et votre souris sur la scène 2D/3D pour tester chaque mouvement sans caméra.',
    },
  ];

  return (
    <section
      id="guide"
      aria-labelledby="guide-heading"
      className="border-t border-cyan-500/20 pt-8 pb-4"
    >
      <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h2
          id="guide-heading"
          className="font-display text-base font-semibold tracking-wide text-cyan-100"
        >
          Fonctionnement de la reconnaissance gestuelle
        </h2>
        <p className="text-xs text-slate-400">
          Analyse locale à 21 points anatomiques · Aucun flux vidéo transmis
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {steps.map((step) => (
          <div
            key={step.index}
            className="rounded-xl holo-surface p-5"
          >
            <h3 className="font-display text-sm font-semibold tracking-wide text-cyan-100">
              <span className="font-mono text-amber-400 mr-2">{step.index}</span>
              {step.title}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              {step.description}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
