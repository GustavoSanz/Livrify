import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonFab,
  IonFabButton,
  IonIcon,
  IonProgressBar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  bookOutline,
  createOutline,
  pencilOutline,
  timeOutline,
  trashOutline,
} from 'ionicons/icons';
import { NotaLeitura } from '../../../core/models/textbook.model';
import { FeedbackService } from '../../../core/services/feedback.service';
import { LivrosService } from '../../../core/services/livros.service';
import { TextbookService } from '../../../core/services/textbook.service';

type AbaTextbook = 'destaques' | 'notes' | 'estatisticas';

@Component({
  selector: 'app-textbook',
  templateUrl: 'textbook.page.html',
  styleUrl: 'textbook.page.scss',
  imports: [RouterLink, IonButton, IonContent, IonFab, IonFabButton, IonIcon, IonProgressBar],
})
export class TextbookPage {
  private readonly textbookService = inject(TextbookService);
  private readonly livrosService = inject(LivrosService);
  private readonly feedback = inject(FeedbackService);

  readonly abaAtiva = signal<AbaTextbook>('destaques');

  readonly minutosHoje = this.livrosService.minutosHoje;
  readonly livrosEmProgresso = this.livrosService.livrosEmProgresso;
  readonly livros = this.livrosService.livros;
  readonly totalNotas = this.textbookService.total;

  readonly itensVisiveis = computed(() => {
    const aba = this.abaAtiva();
    if (aba === 'destaques') {
      return this.textbookService.destaques();
    }
    if (aba === 'notes') {
      return this.textbookService.notas();
    }
    return this.textbookService.todas();
  });

  constructor() {
    addIcons({
      timeOutline,
      bookOutline,
      pencilOutline,
      createOutline,
      trashOutline,
      addOutline,
    });
  }

  ionViewWillEnter(): void {
    void this.livrosService.carregar();
    void this.textbookService.carregar();
  }

  async eliminar(item: NotaLeitura): Promise<void> {
    const confirmou = await this.feedback.confirmar(
      `Queres eliminar esta anotação de "${item.livroTitulo}"?`,
      'Eliminar',
    );
    if (!confirmou) {
      return;
    }
    await this.textbookService.eliminar(item.id);
    await this.feedback.sucesso('Anotação eliminada.');
  }
}
