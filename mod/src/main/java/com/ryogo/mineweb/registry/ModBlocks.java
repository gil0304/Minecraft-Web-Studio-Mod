package com.ryogo.mineweb.registry;

import com.ryogo.mineweb.MineWebStudio;
import com.ryogo.mineweb.block.MineWebMonitorBlock;
import com.ryogo.mineweb.block.MineWebPcBlock;
import net.fabricmc.fabric.api.itemgroup.v1.ItemGroupEvents;
import net.minecraft.block.AbstractBlock;
import net.minecraft.block.Block;
import net.minecraft.block.MapColor;
import net.minecraft.item.BlockItem;
import net.minecraft.item.Item;
import net.minecraft.item.ItemGroups;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.registry.RegistryKey;
import net.minecraft.registry.RegistryKeys;
import net.minecraft.sound.BlockSoundGroup;
import net.minecraft.util.Identifier;

public final class ModBlocks {
	public static final MineWebPcBlock MINEWEB_PC = register(
			"mineweb_pc",
			new MineWebPcBlock(AbstractBlock.Settings.create()
					.registryKey(blockKey("mineweb_pc"))
					.mapColor(MapColor.DEEPSLATE_GRAY)
					.strength(2.8F, 6.0F)
					.sounds(BlockSoundGroup.METAL)
					.nonOpaque())
	);

	public static final MineWebMonitorBlock MINEWEB_MONITOR = register(
			"mineweb_monitor",
			new MineWebMonitorBlock(AbstractBlock.Settings.create()
					.registryKey(blockKey("mineweb_monitor"))
					.mapColor(MapColor.BLACK)
					.strength(2.2F, 4.0F)
					.sounds(BlockSoundGroup.GLASS)
					.nonOpaque()
					.luminance(state -> 6))
	);

	public static final Block MINEWEB_KEYBOARD = register(
			"mineweb_keyboard",
			new Block(AbstractBlock.Settings.create()
					.registryKey(blockKey("mineweb_keyboard"))
					.mapColor(MapColor.BLACK)
					.strength(0.8F)
					.sounds(BlockSoundGroup.STONE)
					.nonOpaque())
	);

	public static final Block MINEWEB_MOUSE = register(
			"mineweb_mouse",
			new Block(AbstractBlock.Settings.create()
					.registryKey(blockKey("mineweb_mouse"))
					.mapColor(MapColor.WHITE_GRAY)
					.strength(0.6F)
					.sounds(BlockSoundGroup.STONE)
					.nonOpaque())
	);

	private ModBlocks() {
	}

	public static void register() {
		registerItemGroups();
		MineWebStudio.LOGGER.info("Registered MineWeb blocks.");
	}

	private static void registerItemGroups() {
		ItemGroupEvents.modifyEntriesEvent(ItemGroups.FUNCTIONAL).register(entries -> {
			entries.add(MINEWEB_PC);
			entries.add(MINEWEB_MONITOR);
			entries.add(MINEWEB_KEYBOARD);
			entries.add(MINEWEB_MOUSE);
		});
		ItemGroupEvents.modifyEntriesEvent(ItemGroups.SEARCH).register(entries -> {
			entries.add(MINEWEB_PC);
			entries.add(MINEWEB_MONITOR);
			entries.add(MINEWEB_KEYBOARD);
			entries.add(MINEWEB_MOUSE);
		});
	}

	private static <T extends Block> T register(String name, T block) {
		Identifier id = MineWebStudio.id(name);
		Registry.register(Registries.BLOCK, id, block);
		Registry.register(
				Registries.ITEM,
				id,
				new BlockItem(block, new Item.Settings()
						.registryKey(itemKey(name))
						.useBlockPrefixedTranslationKey())
		);
		return block;
	}

	private static RegistryKey<Block> blockKey(String name) {
		return RegistryKey.of(RegistryKeys.BLOCK, MineWebStudio.id(name));
	}

	private static RegistryKey<Item> itemKey(String name) {
		return RegistryKey.of(RegistryKeys.ITEM, MineWebStudio.id(name));
	}
}
