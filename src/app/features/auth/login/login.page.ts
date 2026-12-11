import { Component, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonIcon, IonInput, IonNote } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { serverOutline } from 'ionicons/icons';
import { ApiServidorService } from '../../../core/services/api-servidor.service';
import { AuthService } from '../../../core/services/auth.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { mensagemErro } from '../../../core/utils/mensagens-validacao';

@Component({
  selector: 'app-login',
  templateUrl: 'login.page.html',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonNote,
  ],
})
export class LoginPage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);
  protected readonly api = inject(ApiServidorService);

  readonly mostrarConfigServidor = signal(false);
  readonly urlServidor = signal('');

  readonly formulario = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  constructor() {
    addIcons({ serverOutline });
  }

  async ionViewWillEnter(): Promise<void> {
    await this.api.iniciar();
    this.urlServidor.set(this.api.urlPersonalizado() || this.api.urlAtivo());
  }

  erro(campo: 'email' | 'password'): string {
    return mensagemErro(this.formulario.controls[campo], campo === 'email' ? 'Email' : 'Palavra-passe');
  }

  async guardarServidor(): Promise<void> {
    await this.api.definirUrl(this.urlServidor());
    if (this.api.postgresLigado()) {
      await this.feedback.sucesso('PostgreSQL ligado! Já podes criar conta ou entrar.');
      this.mostrarConfigServidor.set(false);
    } else {
      await this.feedback.erro(
        this.api.erroLigacao() || 'Servidor PostgreSQL não encontrado neste endereço.',
      );
    }
  }

  async entrar(): Promise<void> {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const { email, password } = this.formulario.getRawValue();
    try {
      await this.auth.entrar(email, password);
      await this.router.navigateByUrl('/tabs', { replaceUrl: true });
    } catch (e) {
      await this.feedback.erro(e instanceof Error ? e.message : 'Não foi possível iniciar sessão.');
    }
  }
}
