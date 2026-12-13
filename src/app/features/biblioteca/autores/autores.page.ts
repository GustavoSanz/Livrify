import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSearchbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBackOutline, personOutline } from 'ionicons/icons';
import { LivrosService } from '../../../core/services/livros.service';

@Component({
  selector: 'app-autores',
  templateUrl: 'autores.page.html',
  styleUrl: 'autores.page.scss',
  imports: [
    FormsModule,
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonSearchbar,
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

  constructor() {
    addIcons({ arrowBackOutline, personOutline });
  }

  ionViewWillEnter(): void {
    void this.livrosService.carregar();
  }
}
