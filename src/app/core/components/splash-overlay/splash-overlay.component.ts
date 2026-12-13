import { Component, OnDestroy, OnInit, output, signal } from '@angular/core';

@Component({
  selector: 'app-splash-overlay',
  standalone: true,
  templateUrl: './splash-overlay.component.html',
})
export class SplashOverlayComponent implements OnInit, OnDestroy {
  readonly concluido = output<void>();

  protected readonly aSair = signal(false);

  private temporizadorSaida?: ReturnType<typeof setTimeout>;
  private temporizadorFim?: ReturnType<typeof setTimeout>;
  private jaTerminou = false;

  ngOnInit(): void {
    const reduzMovimento =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const atrasoSaidaMs = reduzMovimento ? 600 : 2800;

    this.temporizadorSaida = setTimeout(() => {
      this.iniciarSaida();
    }, atrasoSaidaMs);
  }

  ngOnDestroy(): void {
    this.limparTemporizadores();
  }

  protected saltarSplash(): void {
    this.iniciarSaida();
  }

  private iniciarSaida(): void {
    if (this.jaTerminou) {
      return;
    }
    this.jaTerminou = true;
    this.limparTemporizadores();
    this.aSair.set(true);

    const reduzMovimento =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const duracaoFadeMs = reduzMovimento ? 180 : 600;

    this.temporizadorFim = setTimeout(() => {
      this.concluido.emit();
    }, duracaoFadeMs);
  }

  private limparTemporizadores(): void {
    if (this.temporizadorSaida) {
      clearTimeout(this.temporizadorSaida);
      this.temporizadorSaida = undefined;
    }
    if (this.temporizadorFim) {
      clearTimeout(this.temporizadorFim);
      this.temporizadorFim = undefined;
    }
  }
}
