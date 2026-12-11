import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonSearchbar,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { LivrosService } from '../../../core/services/livros.service';

@Component({
  selector: 'app-autores',
  templateUrl: 'autores.page.html',
  styleUrl: 'autores.page.scss',
  imports: [
    FormsModule,
    RouterLink,
    IonBackButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonItem,
    IonLabel,
    IonList,
    IonSearchbar,
    IonTitle,
    IonToolbar,
  ],
})
export class AutoresPage {
  private readonly livrosService = inject(LivrosService);

  readonly pesquisa = signal('');

  readonly autoresFiltrados = computed(() => {
    const termo = this.pesquisa().trim().toLowerCase();
    return this.livrosService
      .autores()
      .filter((a) => !termo || a.nome.toLowerCase().includes(termo));
  });

  ionViewWillEnter(): void {
    void this.livrosService.carregar();
  }
}
