import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSearchbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  albumsOutline,
  chevronForwardOutline,
  documentTextOutline,
  listOutline,
  peopleOutline,
  personOutline,
  pricetagOutline,
} from 'ionicons/icons';
import { AuthService } from '../../core/services/auth.service';
import { LivrosService } from '../../core/services/livros.service';

@Component({
  selector: 'app-inicio',
  templateUrl: 'inicio.page.html',
  styleUrl: 'inicio.page.scss',
  imports: [
    FormsModule,
    RouterLink,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonSearchbar,
  ],
})
export class InicioPage {
  private readonly livrosService = inject(LivrosService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly utilizador = this.authService.utilizador;
  readonly recentes = this.livrosService.recentementeLidos;
  readonly pesquisa = signal('');

  constructor() {
    addIcons({
      personOutline,
      chevronForwardOutline,
      peopleOutline,
      albumsOutline,
      pricetagOutline,
      documentTextOutline,
      listOutline,
    });
  }

  ionViewWillEnter(): void {
    void this.livrosService.carregar();
  }

  async pesquisar(): Promise<void> {
    const termo = this.pesquisa().trim();
    await this.router.navigate(['/tabs/library'], {
      queryParams: termo ? { q: termo } : undefined,
    });
  }
}
