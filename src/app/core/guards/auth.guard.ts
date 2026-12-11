import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { LivrosService } from '../services/livros.service';

/** Só deixa abrir a página se existir sessão iniciada; caso contrário vai para Onboarding ou Hub Auth. */
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  if (auth.autenticado()) {
    return true;
  }

  const router = inject(Router);
  const visto = await inject(LivrosService).onboardingVisto();
  return router.createUrlTree([visto ? '/auth' : '/boas-vindas']);
};
