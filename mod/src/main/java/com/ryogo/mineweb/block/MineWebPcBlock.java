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

public class MineWebPcBlock extends BlockWithEntity {
	public static final MapCodec<MineWebPcBlock> CODEC = createCodec(MineWebPcBlock::new);
	public static final EnumProperty<Direction> FACING = Properties.HORIZONTAL_FACING;

	public MineWebPcBlock(Settings settings) {
		super(settings);
		setDefaultState(getStateManager().getDefaultState().with(FACING, Direction.NORTH));
	}

	@Override
	protected MapCodec<? extends BlockWithEntity> getCodec() {
		return CODEC;
	}

	@Override
	public BlockEntity createBlockEntity(BlockPos pos, BlockState state) {
		return new MineWebPcBlockEntity(pos, state);
	}

	@Override
	protected ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player, BlockHitResult hit) {
		BlockEntity blockEntity = world.getBlockEntity(pos);
		if (!(blockEntity instanceof MineWebPcBlockEntity pc)) {
			return ActionResult.PASS;
		}
		pc.ensureInitialized(player);
		if (player.isSneaking()) {
			if (!world.isClient()) {
				ComputerLinkManager.select(player, pc.getComputerId(), pc.getComputerName(), pc.getDefaultProjectId());
				player.sendMessage(Text.literal("MineWeb PCをリンク元に選択しました。Monitorをスニーク右クリックすると接続できます。"), true);
			}
			return ActionResult.SUCCESS;
		}
		if (!pc.canEdit(player)) {
			player.sendMessage(Text.literal("このPCを編集する権限がありません。"), true);
			return ActionResult.FAIL;
		}
		if (world.isClient()) {
			MineWebClientHooks.openComputer(pc.getComputerId(), pc.getComputerName(), pos);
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
