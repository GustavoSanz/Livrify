import { Component, ViewChild, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { IonApp, IonRouterOutlet, NavController, Platform } from '@ionic/angular';
import { SplashOverlayComponent } from './core/components/splash-overlay/splash-overlay.component';
import { AtualizacaoService } from './core/services/atualizacao.service';
import { FeedbackService } from './core/services/feedback.service';

interface AvisoAndroidPlugin {
  mostrarAvisoInstavel(opts: { titulo: string; mensagem: string; botao: string }): Promise<void>;
}

const AvisoAndroidLivrify = registerPlugin<AvisoAndroidPlugin>('AvisoAndroidLivrify');

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet, SplashOverlayComponent],
})
export class AppComponent {
  @ViewChild(IonRouterOutlet, { static: false }) private routerOutlet?: IonRouterOutlet;

  protected readonly mostrarSplash = signal(true);
  private avisoInicialMostrado = false;

  private readonly platform = inject(Platform);
  private readonly router = inject(Router);
  private readonly navCtrl = inject(NavController);
  private readonly atualizacao = inject(AtualizacaoService);
  private readonly feedback = inject(FeedbackService);

  constructor() {
    this.configurarBotaoVoltarAndroid();
    void this.atualizacao.carregarVersaoAtual();
  }

  protected fecharSplash(): void {
    this.mostrarSplash.set(false);
    void this.exibirAvisoInicial();
  }

  private async exibirAvisoInicial(): Promise<void> {
    if (!this.avisoInicialMostrado) {
      this.avisoInicialMostrado = true;
      const titulo = 'Livrify · Versão Muito Instável';
      const mensagem =
        'Esta versão de testes encontra-se bastante instável. É esperado encontrares vários bugs visuais, diferenças de layout ou falhas temporárias enquanto finalizamos o design.';

      try {
        if (Capacitor.isNativePlatform()) {
          await AvisoAndroidLivrify.mostrarAvisoInstavel({
            titulo,
            mensagem,
            botao: 'Entendi',
          });
        } else {
          await this.feedback.aviso(mensagem, titulo, 'Aviso de desenvolvimento');
        }
      } catch {
        // fallback caso o plugin nativo não esteja registado
      }
    }

    await this.atualizacao.verificarNoArranque();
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
