import { inject, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  RouteReuseStrategy,
  provideRouter,
  withComponentInputBinding,
  withPreloading,
  PreloadAllModules,
} from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { AuthService } from './app/core/services/auth.service';
import { fadeNavAnimation } from './app/core/utils/fade-nav.animation';

bootstrapApplication(AppComponent, {
  providers: [
    // Antes de mostrar qualquer página, recupera a sessão guardada e cria a conta demo
    provideAppInitializer(() => inject(AuthService).iniciar()),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular({ navAnimation: fadeNavAnimation }),
    provideRouter(routes, withPreloading(PreloadAllModules), withComponentInputBinding()),
  ],
});
