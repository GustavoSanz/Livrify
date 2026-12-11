import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import { AuthService } from '../../../core/services/auth.service';
import { LivrosService } from '../../../core/services/livros.service';

@Component({
  selector: 'app-boas-vindas',
  templateUrl: 'boas-vindas.page.html',
  styleUrl: 'boas-vindas.page.scss',
  imports: [IonButton, IonContent],
})
export class BoasVindasPage {
  private readonly livros = inject(LivrosService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  async comecar(): Promise<void> {
    await this.livros.marcarOnboardingVisto();
    const destino = this.auth.autenticado() ? '/tabs/inicio' : '/login';
    await this.router.navigateByUrl(destino, { replaceUrl: true });
  }
}
