package com.ryogo.mineweb;

import com.ryogo.mineweb.bridge.MineWebBridgeServer;
import com.ryogo.mineweb.registry.ModBlockEntities;
import com.ryogo.mineweb.registry.ModBlocks;
import net.minecraft.util.Identifier;
import net.fabricmc.api.ModInitializer;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class MineWebStudio implements ModInitializer {
	public static final String MOD_ID = "mineweb_studio";

	public static final Logger LOGGER = LoggerFactory.getLogger(MOD_ID);

	public static Identifier id(String path) {
		return Identifier.of(MOD_ID, path);
	}

	@Override
	public void onInitialize() {
		ModBlocks.register();
		ModBlockEntities.register();
		MineWebBridgeServer.getInstance().start();
		LOGGER.info("MineWeb Studio initialized.");
	}
}
