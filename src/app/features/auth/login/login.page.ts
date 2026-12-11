import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonInput, IonNote } from '@ionic/angular';
import { AuthService } from '../../../core/services/auth.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { mensagemErro } from '../../../core/utils/mensagens-validacao';

@Component({
  selector: 'app-login',
  templateUrl: 'login.page.html',
  imports: [ReactiveFormsModule, RouterLink, IonButton, IonContent, IonInput, IonNote],
})
export class LoginPage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly formulario = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  erro(campo: 'email' | 'password'): string {
    return mensagemErro(this.formulario.controls[campo], campo === 'email' ? 'Email' : 'Palavra-passe');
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
