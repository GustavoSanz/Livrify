import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBackOutline } from 'ionicons/icons';
import { LivrosService } from '../../../core/services/livros.service';

@Component({
  selector: 'app-autor-livros',
  templateUrl: 'autor-livros.page.html',
  styleUrl: 'autor-livros.page.scss',
  imports: [RouterLink, IonContent, IonIcon],
})
export class AutorLivrosPage {
  private readonly livrosService = inject(LivrosService);

  readonly autor = input.required<string>();

  readonly nomeAutor = computed(() => decodeURIComponent(this.autor()));
  readonly livrosDoAutor = computed(() => this.livrosService.livrosDoAutor(this.nomeAutor()));

  constructor() {
    addIcons({ arrowBackOutline });
  }

  ionViewWillEnter(): void {
    void this.livrosService.carregar();
  }
}
