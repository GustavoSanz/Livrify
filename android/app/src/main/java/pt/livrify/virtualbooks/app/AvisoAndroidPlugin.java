package pt.livrify.virtualbooks.app;

import android.app.Activity;
import android.app.AlertDialog;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AvisoAndroidLivrify")
public class AvisoAndroidPlugin extends Plugin {

    @PluginMethod
    public void mostrarAvisoInstavel(PluginCall call) {
        String titulo = call.getString("titulo", "Aviso · Build Instável");
        String mensagem = call.getString(
            "mensagem",
            "Esta app está numa fase muito instável de desenvolvimento. É esperado que encontres vários bugs visuais e pequenas falhas enquanto afinamos o design."
        );
        String botao = call.getString("botao", "Entendi");

        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.resolve();
            return;
        }

        activity.runOnUiThread(() -> {
            new AlertDialog.Builder(activity)
                .setIcon(android.R.drawable.ic_dialog_alert)
                .setTitle(titulo)
                .setMessage(mensagem)
                .setCancelable(false)
                .setPositiveButton(botao, (dialog, which) -> call.resolve())
                .show();
        });
    }
}
