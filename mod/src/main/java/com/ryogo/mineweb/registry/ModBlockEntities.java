package com.ryogo.mineweb.registry;

import com.ryogo.mineweb.MineWebStudio;
import com.ryogo.mineweb.block.MineWebMonitorBlockEntity;
import com.ryogo.mineweb.block.MineWebPcBlockEntity;
import net.fabricmc.fabric.api.object.builder.v1.block.entity.FabricBlockEntityTypeBuilder;
import net.minecraft.block.entity.BlockEntityType;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;

public final class ModBlockEntities {
	public static final BlockEntityType<MineWebPcBlockEntity> MINEWEB_PC = Registry.register(
			Registries.BLOCK_ENTITY_TYPE,
			MineWebStudio.id("mineweb_pc"),
			FabricBlockEntityTypeBuilder.create(MineWebPcBlockEntity::new, ModBlocks.MINEWEB_PC).build()
	);

	public static final BlockEntityType<MineWebMonitorBlockEntity> MINEWEB_MONITOR = Registry.register(
			Registries.BLOCK_ENTITY_TYPE,
			MineWebStudio.id("mineweb_monitor"),
			FabricBlockEntityTypeBuilder.create(MineWebMonitorBlockEntity::new, ModBlocks.MINEWEB_MONITOR).build()
	);

	private ModBlockEntities() {
	}

	public static void register() {
		MineWebStudio.LOGGER.info("Registered MineWeb block entities.");
	}
}
