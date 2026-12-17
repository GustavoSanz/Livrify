import { Component, DestroyRef, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { AuthService } from '../../../core/services/auth.service';
import { LivrosService } from '../../../core/services/livros.service';

interface SlideIntroducao {
  tituloLinha1: string;
  tituloLinha2: string;
  descricao: string;
  imagem: string;
  alt: string;
}

const DURACAO_SLIDE_MS = 4500;

const SLIDES: SlideIntroducao[] = [
  {
    tituloLinha1: 'Explore the world',
    tituloLinha2: 'of books',
    descricao:
      'Descobre histórias inesquecíveis e explora milhares de livros clássicos e modernos ao teu ritmo.',
    imagem: 'assets/images/onboarding-1.png',
    alt: 'Livros abertos iluminados',
  },
  {
    tituloLinha1: 'Read as much as',
    tituloLinha2: 'you can!',
    descricao:
      'Lê livros completos online ou offline e ouve capítulos em audiolivro com vozes expressivas.',
    imagem: 'assets/images/onboarding-2.png',
    alt: 'Pilha de livros clássicos',
  },
  {
    tituloLinha1: 'And take your',
    tituloLinha2: 'own notes!',
    descricao:
      'Guarda citações favoritas com um toque, escreve reflexões e organiza tudo no teu TextBook.',
    imagem: 'assets/images/onboarding-3.png',
    alt: 'Caderno aberto com anotações e caneta',
  },
];

@Component({
  selector: 'app-boas-vindas',
  templateUrl: 'boas-vindas.page.html',
  imports: [IonContent],
})
export class BoasVindasPage {
  private readonly livros = inject(LivrosService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly slides = SLIDES;
  protected readonly indice = signal(0);

  private toqueInicialX = 0;
  private timerSlide: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.reiniciarTimerAuto();
    this.destroyRef.onDestroy(() => this.pararTimerAuto());
  }

  ionViewWillEnter(): void {
    this.indice.set(0);
    this.reiniciarTimerAuto();
  }

  ionViewWillLeave(): void {
    this.pararTimerAuto();
  }

  private reiniciarTimerAuto(): void {
    this.pararTimerAuto();
    this.timerSlide = setInterval(() => {
      this.indice.update((i) => (i + 1) % this.slides.length);
    }, DURACAO_SLIDE_MS);
  }

  private pararTimerAuto(): void {
    if (this.timerSlide) {
      clearInterval(this.timerSlide);
      this.timerSlide = null;
    }
  }

  protected aoIniciarToque(evento: TouchEvent): void {
    this.toqueInicialX = evento.touches[0]?.clientX ?? 0;
  }

  protected aoTerminarToque(evento: TouchEvent): void {
    const xFinal = evento.changedTouches[0]?.clientX ?? 0;
    const delta = xFinal - this.toqueInicialX;
    if (Math.abs(delta) < 40) return;

    if (delta < 0 && this.indice() < this.slides.length - 1) {
      this.indice.update((i) => i + 1);
      this.reiniciarTimerAuto();
    } else if (delta > 0 && this.indice() > 0) {
      this.indice.update((i) => i - 1);
      this.reiniciarTimerAuto();
    }
  }

  protected selecionarSlide(pos: number): void {
    this.indice.set(pos);
    this.reiniciarTimerAuto();
  }

  async concluir(): Promise<void> {
    this.pararTimerAuto();
    await this.livros.marcarOnboardingVisto();
    const destino = this.auth.autenticado() ? '/tabs/inicio' : '/auth';
    await this.router.navigateByUrl(destino, { replaceUrl: true });
  }
}
