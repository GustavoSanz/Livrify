import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonProgressBar,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  checkmarkOutline,
  cloudDownloadOutline,
  serverOutline,
  sparklesOutline,
  syncOutline,
  volumeHighOutline,
} from 'ionicons/icons';
import { ApiServidorService } from '../../../core/services/api-servidor.service';
import { AtualizacaoService } from '../../../core/services/atualizacao.service';
import { AudiolivroService } from '../../../core/services/audiolivro.service';
import { AuthService } from '../../../core/services/auth.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { LivrosService } from '../../../core/services/livros.service';
import { TextbookService } from '../../../core/services/textbook.service';

@Component({
  selector: 'app-perfil',
  templateUrl: 'perfil.page.html',
  imports: [
    FormsModule,
    RouterLink,
    IonBackButton,
    IonButtons,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonProgressBar,
    IonTitle,
    IonToolbar,
  ],
})
export class PerfilPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly feedback = inject(FeedbackService);
  private readonly livrosService = inject(LivrosService);
  private readonly textbookService = inject(TextbookService);
  protected readonly audiolivro = inject(AudiolivroService);
  protected readonly api = inject(ApiServidorService);
  protected readonly atualizacao = inject(AtualizacaoService);

  readonly utilizador = this.auth.utilizador;
  readonly modoServidor = this.auth.modoServidor;
  readonly chaveGemini = signal('');
  readonly urlServidor = signal('');
  readonly aSincronizar = signal(false);

  constructor() {
    addIcons({
      sparklesOutline,
      volumeHighOutline,
      checkmarkOutline,
      cloudDownloadOutline,
      serverOutline,
      syncOutline,
    });
  }

  async ionViewWillEnter(): Promise<void> {
    await Promise.all([
      this.audiolivro.carregarConfig(),
      this.api.iniciar(),
      this.atualizacao.carregarVersaoAtual(),
    ]);
    this.chaveGemini.set(this.audiolivro.config().geminiApiKey);
    this.urlServidor.set(this.api.urlPersonalizado() || this.api.urlAtivo());
  }

  async guardarChaveGemini(): Promise<void> {
    const limpa = this.chaveGemini().trim();
    await this.audiolivro.atualizarConfig({ geminiApiKey: limpa, preferirGemini: true });
    await this.feedback.sucesso(
      limpa ? 'Chave Gemini TTS guardada!' : 'Chave Gemini removida.',
    );
  }

  async testarVoz(): Promise<void> {
    try {
      await this.audiolivro.ouvirAmostra();
    } catch {
      await this.feedback.erro('Não foi possível reproduzir a amostra.');
    }
  }

  async guardarETestarServidor(): Promise<void> {
    await this.api.definirUrl(this.urlServidor());
    if (this.api.postgresLigado()) {
      await this.feedback.sucesso('PostgreSQL ligado com sucesso!');
    } else {
      await this.feedback.erro(
        this.api.erroLigacao() || 'Não foi possível ligar ao PostgreSQL.',
      );
    }
  }

  async sincronizarAgora(): Promise<void> {
    if (!this.modoServidor()) {
      await this.feedback.erro(
        'Inicia sessão com uma conta do PostgreSQL (não demo) para sincronizar.',
      );
      return;
    }

    this.aSincronizar.set(true);
    try {
      await Promise.all([
        this.livrosService.carregar(true),
        this.textbookService.carregar(true),
      ]);
      await this.feedback.sucesso('Biblioteca e TextBook sincronizados com o PostgreSQL!');
    } catch {
      await this.feedback.erro('Falha ao sincronizar com o servidor PostgreSQL.');
    } finally {
      this.aSincronizar.set(false);
    }
  }

  async terminarSessao(): Promise<void> {
    await this.auth.sair();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
