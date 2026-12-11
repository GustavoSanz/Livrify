import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonInput, IonNote } from '@ionic/angular';
import { AuthService } from '../../../core/services/auth.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { mensagemErro } from '../../../core/utils/mensagens-validacao';

@Component({
  selector: 'app-registo',
  templateUrl: 'registo.page.html',
  imports: [ReactiveFormsModule, RouterLink, IonButton, IonContent, IonInput, IonNote],
})
export class RegistoPage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly formulario = this.fb.nonNullable.group({
    nome: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(40)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  erro(campo: 'nome' | 'email' | 'password'): string {
    const nomes = { nome: 'Nome', email: 'Email', password: 'Palavra-passe' };
    return mensagemErro(this.formulario.controls[campo], nomes[campo]);
  }

  async registar(): Promise<void> {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const { nome, email, password } = this.formulario.getRawValue();
    try {
      await this.auth.registar(nome, email, password);
      await this.feedback.sucesso('Conta criada com sucesso.');
      await this.router.navigateByUrl('/tabs', { replaceUrl: true });
    } catch (e) {
      await this.feedback.erro(e instanceof Error ? e.message : 'Não foi possível criar a conta.');
    }
  }
}
