package com.ryogo.mineweb.client;

import net.minecraft.util.math.BlockPos;

public final class MineWebClientHooks {
	@FunctionalInterface
	public interface ComputerOpener {
		void open(String computerId, String computerName, BlockPos pos);
	}

	private static ComputerOpener opener = (computerId, computerName, pos) -> {
	};

	private MineWebClientHooks() {
	}

	public static void setOpener(ComputerOpener opener) {
		MineWebClientHooks.opener = opener;
	}

	public static void openComputer(String computerId, String computerName, BlockPos pos) {
		opener.open(computerId, computerName, pos);
	}
}
