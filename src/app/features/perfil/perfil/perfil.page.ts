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
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkOutline, sparklesOutline, volumeHighOutline } from 'ionicons/icons';
import { AudiolivroService } from '../../../core/services/audiolivro.service';
import { AuthService } from '../../../core/services/auth.service';
import { FeedbackService } from '../../../core/services/feedback.service';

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
    IonTitle,
    IonToolbar,
  ],
})
export class PerfilPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly feedback = inject(FeedbackService);
  protected readonly audiolivro = inject(AudiolivroService);

  readonly utilizador = this.auth.utilizador;
  readonly chaveGemini = signal('');

  constructor() {
    addIcons({ sparklesOutline, volumeHighOutline, checkmarkOutline });
  }

  async ionViewWillEnter(): Promise<void> {
    await this.audiolivro.carregarConfig();
    this.chaveGemini.set(this.audiolivro.config().geminiApiKey);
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

  async terminarSessao(): Promise<void> {
    await this.auth.sair();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
