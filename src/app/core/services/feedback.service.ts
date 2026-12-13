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

  async sucesso(mensagem: string, titulo = 'Tudo pronto!'): Promise<void> {
    const alerta = await this.alertController.create({
      header: titulo,
      message: mensagem,
      cssClass: 'livrify-alerta livrify-alerta-sucesso',
      buttons: [{ text: 'Continuar', cssClass: 'livrify-btn-primario' }],
    });
    await alerta.present();
    await alerta.onDidDismiss();
  }

  async erro(mensagem: string, titulo = 'Ocorreu um problema'): Promise<void> {
    const alerta = await this.alertController.create({
      header: titulo,
      message: mensagem,
      cssClass: 'livrify-alerta livrify-alerta-erro',
      buttons: [{ text: 'Fechar', cssClass: 'livrify-btn-perigo' }],
    });
    await alerta.present();
    await alerta.onDidDismiss();
  }

  async aviso(mensagem: string, titulo = 'Aviso', subtitulo?: string): Promise<void> {
    const alerta = await this.alertController.create({
      header: titulo,
      subHeader: subtitulo,
      message: mensagem,
      cssClass: 'livrify-alerta livrify-alerta-aviso',
      buttons: [{ text: 'Entendi', cssClass: 'livrify-btn-primario' }],
    });
    await alerta.present();
    await alerta.onDidDismiss();
  }

  async toastRapido(mensagem: string): Promise<void> {
    const toast = await this.toastController.create({
      message: mensagem,
      duration: 2000,
      position: 'bottom',
      cssClass: 'livrify-toast livrify-toast-sucesso',
    });
    await toast.present();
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
      cssClass: 'livrify-alerta livrify-alerta-confirm',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: textoConfirmar, role: 'confirm', cssClass: 'livrify-btn-primario' },
      ],
    });
    await alerta.present();
    const { role } = await alerta.onDidDismiss();
    return role === 'confirm';
  }
}
