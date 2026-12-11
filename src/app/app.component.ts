import { Component, ViewChild, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { IonApp, IonRouterOutlet, NavController, Platform } from '@ionic/angular';
import { SplashOverlayComponent } from './core/components/splash-overlay/splash-overlay.component';
import { AtualizacaoService } from './core/services/atualizacao.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet, SplashOverlayComponent],
})
export class AppComponent {
  @ViewChild(IonRouterOutlet, { static: false }) private routerOutlet?: IonRouterOutlet;

  protected readonly mostrarSplash = signal(true);

  private readonly platform = inject(Platform);
  private readonly router = inject(Router);
  private readonly navCtrl = inject(NavController);
  private readonly atualizacao = inject(AtualizacaoService);

  constructor() {
    this.configurarBotaoVoltarAndroid();
    void this.atualizacao.carregarVersaoAtual();
  }

  protected fecharSplash(): void {
    this.mostrarSplash.set(false);
    void this.atualizacao.verificarNoArranque();
  }

  private configurarBotaoVoltarAndroid(): void {
    this.platform.backButton.subscribeWithPriority(10, () => {
      if (this.routerOutlet?.canGoBack()) {
        this.navCtrl.back();
        return;
      }

      const urlAtual = this.router.url.split('?')[0];
      const ecrasRaiz = ['/tabs/inicio', '/auth', '/login', '/boas-vindas'];

      if (ecrasRaiz.includes(urlAtual)) {
        void App.exitApp();
      } else {
        void this.navCtrl.navigateBack('/tabs/inicio');
      }
    });
  }
}
