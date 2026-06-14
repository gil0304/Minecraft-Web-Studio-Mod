package com.ryogo.mineweb.client;

import com.ryogo.mineweb.bridge.MineWebBridgeServer;
import com.ryogo.mineweb.client.gui.MineWebScreen;
import net.fabricmc.api.ClientModInitializer;
import net.minecraft.client.MinecraftClient;

public class MineWebClient implements ClientModInitializer {
	@Override
	public void onInitializeClient() {
		MineWebBridgeServer.getInstance().start();
		MineWebClientHooks.setOpener((computerId, computerName, pos) -> {
			String url = MineWebBridgeServer.getInstance().getOsUrl(computerId, computerName);
			MinecraftClient.getInstance().setScreen(new MineWebScreen(computerName, url));
		});
	}
}
