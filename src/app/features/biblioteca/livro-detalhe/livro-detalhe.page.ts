import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { IonButton, IonContent, IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bookOutline,
  closeOutline,
  cloudDownloadOutline,
  ellipsisHorizontal,
  globeOutline,
} from 'ionicons/icons';
import { FeedbackService } from '../../../core/services/feedback.service';
import { LivrosService } from '../../../core/services/livros.service';

@Component({
  selector: 'app-livro-detalhe',
  templateUrl: 'livro-detalhe.page.html',
  styleUrl: 'livro-detalhe.page.scss',
  imports: [RouterLink, IonButton, IonContent, IonIcon, IonSpinner],
})
export class LivroDetalhePage {
  private readonly livrosService = inject(LivrosService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly id = input.required<string>();
  readonly livro = computed(() => this.livrosService.obterPorId(this.id()));
  readonly aDescarregar = signal(false);

  constructor() {
    addIcons({ closeOutline, cloudDownloadOutline, bookOutline, ellipsisHorizontal, globeOutline });
  }

  ionViewWillEnter(): void {
    void this.livrosService.carregar();
  }

  async descarregar(): Promise<void> {
    const atual = this.livro();
    if (!atual || this.aDescarregar()) {
      return;
    }

    this.aDescarregar.set(true);
    try {
      await this.livrosService.descarregarLivro(atual.id);
      await this.feedback.sucesso('Livro descarregado e pronto a ler!');
    } catch {
      await this.feedback.erro('Não foi possível descarregar o texto completo agora.');
    } finally {
      this.aDescarregar.set(false);
    }
  }

  async abrirLeituraExterna(url: string): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      await Browser.open({ url });
    } else {
      window.open(url, '_blank', 'noopener');
    }
  }

  async abrirNota(): Promise<void> {
    const atual = this.livro();
    if (!atual) {
      return;
    }
    await this.router.navigate(['/textbook/nova'], { queryParams: { livroId: atual.id } });
  }
}
