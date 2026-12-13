import { Injectable, inject } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular';

/**
 * Mensagens para o utilizador: toast para confirmar uma ação, alerta para um erro que exige atenção.
 * Usa estes métodos em vez de repetir o código dos controladores em cada página.
 */
@Injectable({ providedIn: 'root' })
export class FeedbackService {
  private readonly toastController = inject(ToastController);
  private readonly alertController = inject(AlertController);

  async sucesso(mensagem: string): Promise<void> {
    const toast = await this.toastController.create({
      message: mensagem,
      duration: 2000,
      position: 'bottom',
      color: 'success',
    });
    await toast.present();
  }

  async erro(mensagem: string): Promise<void> {
    const alerta = await this.alertController.create({
      header: 'Ocorreu um problema',
      message: mensagem,
      buttons: ['OK'],
    });
    await alerta.present();
  }

  /** Pergunta ao utilizador antes de uma ação importante. Devolve true se confirmar. */
  async confirmar(
    mensagem: string,
    textoConfirmar = 'Confirmar',
    titulo = 'Tens a certeza?',
  ): Promise<boolean> {
    const alerta = await this.alertController.create({
      header: titulo,
      message: mensagem,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: textoConfirmar, role: 'confirm' },
      ],
    });
    await alerta.present();
    const { role } = await alerta.onDidDismiss();
    return role === 'confirm';
  }
}
