import { AnimationBuilder, createAnimation } from '@ionic/angular';

/**
 * Transição suave em fade entre ecrãs (Splash -> Boas-Vindas -> Auth -> Login -> Tabs),
 * mantendo o movimento na GPU e respeitando prefers-reduced-motion.
 */
export const fadeNavAnimation: AnimationBuilder = (_baseEl, opts) => {
  const reduzMovimento =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const raiz = createAnimation()
    .duration(reduzMovimento ? 150 : 300)
    .easing('cubic-bezier(0.22, 1, 0.36, 1)');

  const entrar = opts?.enteringEl as HTMLElement | undefined;
  const sair = opts?.leavingEl as HTMLElement | undefined;

  if (entrar) {
    const animEntrar = createAnimation()
      .addElement(entrar)
      .beforeRemoveClass('ion-page-invisible')
      .fromTo('opacity', 0.01, 1);

    if (!reduzMovimento) {
      animEntrar.fromTo('transform', 'scale(0.992)', 'scale(1)');
    }
    raiz.addAnimation(animEntrar);
  }

  if (sair) {
    const animSair = createAnimation()
      .addElement(sair)
      .duration(reduzMovimento ? 120 : 220)
      .easing('ease-out')
      .fromTo('opacity', 1, 0);

    raiz.addAnimation(animSair);
  }

  return raiz;
};
