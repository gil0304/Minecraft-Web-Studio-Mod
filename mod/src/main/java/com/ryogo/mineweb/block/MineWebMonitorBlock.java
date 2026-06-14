package com.ryogo.mineweb.block;

import com.mojang.serialization.MapCodec;
import com.ryogo.mineweb.client.MineWebClientHooks;
import com.ryogo.mineweb.util.ComputerLinkManager;
import net.minecraft.block.BlockRenderType;
import net.minecraft.block.BlockState;
import net.minecraft.block.BlockWithEntity;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemPlacementContext;
import net.minecraft.state.StateManager;
import net.minecraft.state.property.EnumProperty;
import net.minecraft.state.property.Properties;
import net.minecraft.text.Text;
import net.minecraft.util.ActionResult;
import net.minecraft.util.BlockMirror;
import net.minecraft.util.BlockRotation;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.world.World;

public class MineWebMonitorBlock extends BlockWithEntity {
	public static final MapCodec<MineWebMonitorBlock> CODEC = createCodec(MineWebMonitorBlock::new);
	public static final EnumProperty<Direction> FACING = Properties.HORIZONTAL_FACING;

	public MineWebMonitorBlock(Settings settings) {
		super(settings);
		setDefaultState(getStateManager().getDefaultState().with(FACING, Direction.NORTH));
	}

	@Override
	protected MapCodec<? extends BlockWithEntity> getCodec() {
		return CODEC;
	}

	@Override
	public BlockEntity createBlockEntity(BlockPos pos, BlockState state) {
		return new MineWebMonitorBlockEntity(pos, state);
	}

	@Override
	protected ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player, BlockHitResult hit) {
		BlockEntity blockEntity = world.getBlockEntity(pos);
		if (!(blockEntity instanceof MineWebMonitorBlockEntity monitor)) {
			return ActionResult.PASS;
		}
		if (player.isSneaking()) {
			if (!world.isClient()) {
				ComputerLinkManager.SelectedComputer selected = ComputerLinkManager.getSelected(player);
				if (selected == null) {
					player.sendMessage(Text.literal("先にMineWeb PCをスニーク右クリックしてリンク元に選択してください。"), true);
				} else {
					monitor.linkTo(selected.computerId(), selected.defaultProjectId());
					player.sendMessage(Text.literal("MineWeb Monitorを " + selected.computerName() + " に接続しました。"), true);
				}
			}
			return ActionResult.SUCCESS;
		}
		if (monitor.getLinkedComputerId().isBlank()) {
			player.sendMessage(Text.literal("MineWeb Monitor is not linked to a PC yet."), true);
			return ActionResult.SUCCESS;
		}
		if (world.isClient()) {
			MineWebClientHooks.openComputer(monitor.getLinkedComputerId(), "MineWeb Monitor", pos);
		}
		return ActionResult.SUCCESS;
	}

	@Override
	protected BlockRenderType getRenderType(BlockState state) {
		return BlockRenderType.MODEL;
	}

	@Override
	public BlockState getPlacementState(ItemPlacementContext ctx) {
		Direction direction = ctx.getPlayerLookDirection().getOpposite();
		if (direction.getAxis().isVertical() && ctx.getPlayer() != null) {
			direction = ctx.getPlayer().getHorizontalFacing().getOpposite();
		}
		if (direction.getAxis().isVertical()) {
			direction = Direction.NORTH;
		}
		return getDefaultState().with(FACING, direction);
	}

	@Override
	protected BlockState rotate(BlockState state, BlockRotation rotation) {
		return state.with(FACING, rotation.rotate(state.get(FACING)));
	}

	@Override
	protected BlockState mirror(BlockState state, BlockMirror mirror) {
		return state.rotate(mirror.getRotation(state.get(FACING)));
	}

	@Override
	protected void appendProperties(StateManager.Builder<net.minecraft.block.Block, BlockState> builder) {
		builder.add(FACING);
	}
}
