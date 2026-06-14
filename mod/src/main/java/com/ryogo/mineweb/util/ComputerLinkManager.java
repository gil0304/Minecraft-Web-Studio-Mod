package com.ryogo.mineweb.util;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import net.minecraft.entity.player.PlayerEntity;

public final class ComputerLinkManager {
	private static final Map<UUID, SelectedComputer> SELECTED_COMPUTERS = new ConcurrentHashMap<>();

	private ComputerLinkManager() {
	}

	public static void select(PlayerEntity player, String computerId, String computerName, String defaultProjectId) {
		SELECTED_COMPUTERS.put(player.getUuid(), new SelectedComputer(computerId, computerName, defaultProjectId));
	}

	public static SelectedComputer getSelected(PlayerEntity player) {
		return SELECTED_COMPUTERS.get(player.getUuid());
	}

	public record SelectedComputer(String computerId, String computerName, String defaultProjectId) {
	}
}
