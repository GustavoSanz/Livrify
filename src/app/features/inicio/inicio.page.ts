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
  arrowForwardOutline,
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
  private aNavegarPesquisa = false;

  constructor() {
    addIcons({
      personOutline,
      chevronForwardOutline,
      arrowForwardOutline,
      peopleOutline,
      albumsOutline,
      pricetagOutline,
      documentTextOutline,
      listOutline,
    });
  }

  ionViewWillEnter(): void {
    this.aNavegarPesquisa = false;
    void this.livrosService.carregar();
  }

  aoDigitarNativo(evento: Event): void {
    const target = evento.target as HTMLInputElement | null;
    if (typeof target?.value === 'string') {
      this.pesquisa.set(target.value);
    }
  }

  aoAlterarPesquisa(evento: Event): void {
    const ev = evento as CustomEvent<{ value?: string | null }>;
    if (ev.detail && ev.detail.value !== undefined) {
      this.pesquisa.set(String(ev.detail.value ?? ''));
    }
  }

  aoFalharCapa(evento: Event): void {
    const img = evento.target as HTMLImageElement | null;
    if (!img || img.dataset['fallbackAplicado']) return;
    img.dataset['fallbackAplicado'] = '1';
    img.src = 'assets/images/capa-padrao.svg';
  }

  async pesquisar(barraPesquisa?: IonSearchbar, evento?: Event): Promise<void> {
    evento?.preventDefault();
    if (this.aNavegarPesquisa) return;
    this.aNavegarPesquisa = true;

    try {
      const inputEl = await barraPesquisa?.getInputElement().catch(() => null);
      const valorAtual = String(inputEl?.value ?? barraPesquisa?.value ?? this.pesquisa()).trim();
      this.pesquisa.set(valorAtual);
      await this.router.navigate(['/tabs/library'], {
        queryParams: valorAtual ? { q: valorAtual, auto: String(Date.now()) } : undefined,
      });
    } finally {
      setTimeout(() => {
        this.aNavegarPesquisa = false;
      }, 250);
    }
  }
}
