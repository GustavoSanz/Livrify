import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { LivrosService } from '../../../core/services/livros.service';

@Component({
  selector: 'app-autor-livros',
  templateUrl: 'autor-livros.page.html',
  styleUrl: 'autor-livros.page.scss',
  imports: [RouterLink, IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar],
})
export class AutorLivrosPage {
  private readonly livrosService = inject(LivrosService);

  readonly autor = input.required<string>();

  readonly nomeAutor = computed(() => decodeURIComponent(this.autor()));
  readonly livrosDoAutor = computed(() => this.livrosService.livrosDoAutor(this.nomeAutor()));

  ionViewWillEnter(): void {
    void this.livrosService.carregar();
  }
}
