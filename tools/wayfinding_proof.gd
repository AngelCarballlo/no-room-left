extends SceneTree

var game
var failures:=0
var output:=""
const Shift=preload("res://scripts/shift.gd")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	output=OS.get_environment("CAPTURE_DIR")
	if not output.is_empty():
		DirAccess.make_dir_recursive_absolute(output)
	root.size=Vector2i(390,844)
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await _settle(16)
	_expect(game.route is Shift and game.route.job_id==0,"Starts on the first through service")
	_expect(game.view.get_rect()==Rect2(Vector2.ZERO,game.size),"Rendered world extends to every viewport edge")
	_expect(game.route.phase()=="unload" and not game.ready_button.disabled,"First move is opening the right platform")
	_check_clearance()
	await _snapshot("01-arrival")
	game.reduced=true
	_press(game.ready_button)
	await _settle(2)
	_expect(game.route.phase()=="load" and game.ready_button.disabled and game.pending.get_child_count()==2,"Two visible tickets and no early departure")
	_expect(game.pending.get_child(0).get_child(0).text.contains("Muelle"),"Real ticket shows the right destination")
	await _direct_boarding()
	var tile:=_position(3)
	var before: Dictionary=game.route.snapshot()
	_touch(tile,true)
	_expect(game.route.snapshot()==before and game.held_ticket==0 and game.forecast_hint.contains("Muelle"),"Touchdown previews the seat without mutating the queue")
	var slide:=InputEventScreenDrag.new()
	slide.index=0
	slide.position=_position(7)
	root.push_input(slide,true)
	_expect(game.carriage.drag_target==7,"Dragging before release retargets the forecast")
	_touch(tile,false,true)
	_expect(game.route.snapshot()==before and game.pointer==-2,"Cancelled touch leaves ticket, changes and layout intact")
	_tap_board(3)
	_expect(game.route.cells[3]==3 and game.route.waiting.size()==1,"A released tap commits exactly one ticket")
	_touch(_position(4),true)
	_expect(game.forecast_hint.contains("1 sin salida"),"Bad seat warns of blocked next departure")
	_expect(game.carriage.future_overlay.visible and game.carriage.future_overlay.mesh.get_surface_count()==1,"A hold paints future paths on the actual carriage")
	await _snapshot("02-forecast")
	_touch(_position(4),false,true)
	_expect(not game.carriage.future_overlay.visible,"Cancel removes the trial overlay without boarding anyone")
	_tap_board(7)
	_expect(not game.ready_button.disabled,"Continue only after the platform is empty")
	_press(game.peek_button)
	await _snapshot("03-next-platform")
	_expect(game.peek and game.status.text.begins_with("Próxima:") and not game.ready_button.disabled,"Forecast is explicit and doesn't disable a valid current departure")
	_press(game.peek_button)
	_press(game.ready_button)
	_press(game.ready_button)
	_tap_board(5)
	_tap_board(9)
	_press(game.ready_button)
	_press(game.ready_button)
	_expect(game.route.finished and game.shift_marks.has("0") and not game.dispatch_marks.has("0"),"Campaign completion records its own medal, not a Dispatch mark")
	await _snapshot("04-service-complete")
	_press(game.ready_button)
	_expect(game.route.job_id==1 and not game.route.finished,"Arrival CTA queues the actual next service")
	_press(game.dispatch_button)
	_expect(game.dispatch_layer.visible and game.modal_shade.visible,"Service selection is modal and prevents anything behind it")
	await _snapshot("05-service-board")
	var modal: Dictionary=game.route.snapshot()
	_press(game.ready_button)
	_expect(game.route.snapshot()==modal,"Overlay blocks a departure underneath")
	if not game.dispatch_layer.visible:
		_press(game.dispatch_button)
	_press(game.dispatch_layer.get_child(game.dispatch_layer.get_child_count()-1))
	_expect(not (game.route is Shift) and game.route.stop==0,"Leaving service restores the original Classic checkpoint")
	root.size=Vector2i(320,692)
	await _settle(4)
	_check_clearance()
	root.size=Vector2i(320,568)
	await _settle(4)
	_check_clearance()
	_expect(game.ready_button.is_visible_in_tree() and game.view.get_rect()==Rect2(Vector2.ZERO,game.size),"320-pixel portrait retains the departure and full viewport")
	await _snapshot("06-narrow")
	root.size=Vector2i(390,926)
	await _settle(4)
	_expect(game.ready_button.position.y>800 and game.view.get_rect()==Rect2(Vector2.ZERO,game.size),"A tall screen extends the world and sends the action to the thumb")
	_check_clearance()
	await _snapshot("07-tall")
	if Shift.new().has_method("is_paired"):
		await _paired_proof()
	print("Playable wayfinding UI: ", "PASS" if failures==0 else "FAIL")
	quit(0 if failures==0 else 1)

func _direct_boarding() -> void:
	var checkpoint: Dictionary=game.route.snapshot()
	var physical: Node3D=game.carriage.queue_vis.get_child(0)
	var local: Vector2=game.carriage.camera.unproject_position(physical.global_position+Vector3(0,.45,0))
	var waiter: Vector2=game.view.get_global_transform_with_canvas()*local
	_touch(waiter,true)
	_expect(game.direct_board and game.held_ticket==0,"A real platform waiter captures the gesture")
	_drag_to(_position(3),1)
	_touch(_position(3),false,false,1)
	_expect(game.route.snapshot()==checkpoint and game.held_ticket==0,"A second touch cannot take ownership or drop a waiting passenger")
	_drag_to(_position(3))
	_expect(game.carriage.drag_target==3 and game.boarding_token.visible and game.route.snapshot()==checkpoint,"Hold forecasts the real seat without boarding")
	await _snapshot("09-drag-waiter")
	_touch(_position(3),false)
	_expect(game.route.cells[3]==3 and game.route.waiting.size()==1 and not game.boarding_token.visible,"Release from the waiter boards exactly one passenger")
	var chip: Control=game.pending.get_child(0)
	var ticket: Vector2=chip.get_global_transform_with_canvas()*(chip.size*.5)
	var one: Dictionary=game.route.snapshot()
	_touch(ticket,true)
	_drag_to(_position(4))
	_expect(game.forecast_hint.contains("1 sin salida") and game.route.snapshot()==one,"Dragging the paper ticket shows a real warning")
	await _snapshot("10-drag-ticket")
	_touch(_position(4),false,true)
	_expect(game.route.snapshot()==one and not game.direct_board and not game.boarding_token.visible,"OS touch cancel never places a passenger")
	_touch(ticket,true)
	_touch(ticket,false)
	_expect(game.route.snapshot()==one and game.selected_queue==0,"Tap selects; it does not board from the ticket")
	var second_waiter: Node3D=game.carriage.queue_vis.get_child(0)
	var second_local: Vector2=game.carriage.camera.unproject_position(second_waiter.global_position+Vector3(0,.45,0))
	var second_start: Vector2=game.view.get_global_transform_with_canvas()*second_local
	var old_history: int=game.history.size()
	_touch(second_start,true)
	_drag_to(_position(4))
	_touch(_position(4),false)
	_expect(game.route.cells[4]==4 and game.route.stop==one["stop"] and game.route.phase()=="advance" and game.history.size()==old_history+1,"Warned drop is exactly one board action, never a footer action")
	_press(game.undo)
	_expect(game.route.snapshot()==one,"One undo reverses the warned drop")
	_touch(ticket,true)
	_drag_to(_position(7))
	_touch(_position(7),false)
	_expect(game.route.waiting.is_empty() and game.route.cells[7]==4,"Paper-ticket drag and release boards exactly the dragged traveler")
	_press(game.undo)
	_press(game.undo)
	_expect(game.route.snapshot()==checkpoint,"Two direct gestures each added one undo")

func _drag_to(at: Vector2,index:=0) -> void:
	var e:=InputEventScreenDrag.new()
	e.position=at
	e.index=index
	root.push_input(e,true)

func _check_clearance() -> void:
	var controls: Array[Control]=[game.route_button,game.dispatch_button,game.peek_button,game.undo,game.ready_button]
	for chip in game.pending.get_children():
		controls.push_back(chip)
	for cell in range(12):
		var screen: Vector2=_position(cell)
		for control in controls:
			if not control.is_visible_in_tree():
				continue
			var local := control.get_global_transform_with_canvas().affine_inverse()*screen
			_expect(not Rect2(Vector2.ZERO,control.size).has_point(local),"HUD never covers projected seat %d" % cell)

func _paired_proof() -> void:
	root.size=Vector2i(390,844)
	await _settle(4)
	_press(game.dispatch_button)
	_press(game.service_tab)
	_press(game.dispatch_list.get_child(4))
	_tap_board(5)
	_tap_board(9)
	_press(game.ready_button)
	_tap_board(7)
	await _settle(2)
	_press(game.pending.get_child(1))
	_tap_board(4)
	_tap_board(6)
	_tap_board(5)
	await _settle(2)
	_press(game.pending.get_child(0))
	_tap_board(6)
	_press(game.ready_button)
	_press(game.ready_button)
	var pair_present: bool=game.route.phase()=="load" and game.route.is_paired(0)
	_expect(pair_present,"Real Muelle arrival shows an active paired party")
	if not pair_present:
		return
	var before:Dictionary=game.route.snapshot()
	_expect(game.pending.get_child_count()==1 and game.pending.get_child(0).get_child(0).text.contains("×2"),"Two linked travelers produce one paired ticket")
	var isolated:=_position(8)
	_touch(isolated,true)
	_expect(game.forecast_hint.contains("2 plazas juntas"),"An isolated seat names the actual constraint")
	_touch(isolated,false)
	_expect(game.route.snapshot()==before,"Single-seat release cannot board half of a party")
	var valid:=_position(5)
	await _settle(2)
	var chip: Control=game.pending.get_child(0)
	var ticket: Vector2=chip.get_global_transform_with_canvas()*(chip.size*.5)
	_touch(ticket,true)
	_drag_to(valid)
	_expect(game.second_seat_marker.visible and game.carriage.drag_target==5 and game.route.snapshot()==before,"Hold previews both eligible seats without placing either")
	await _snapshot("08-paired-tickets")
	_touch(valid,false)
	_expect(game.route.waiting.is_empty() and game.carriage.pawns.has(4) and game.carriage.pawns.has(5) and not game.second_seat_marker.visible,"One release animates both seats and clears the marker")
	_press(game.undo)
	_expect(game.route.snapshot()==before and game.pending.get_child_count()==1,"Undo restores the linked pair as one ticket")

func _position(cell: int) -> Vector2:
	var high:=.14 if game.route.cells[cell]<0 else .43
	var local: Vector2=game.carriage.camera.unproject_position(game.carriage.spot(cell)+Vector3(0,high,0))
	_expect(game.carriage.hit(local)==cell,"Projected seat %d has a precise hit target" % cell)
	return game.view.get_global_transform_with_canvas()*local

func _tap_board(cell: int) -> void:
	var p:=_position(cell)
	_touch(p,true)
	_touch(p,false)

func _touch(at: Vector2, down: bool, cancelled:=false, index:=0) -> void:
	var e:=InputEventScreenTouch.new()
	e.position=at
	e.index=index
	e.pressed=down
	e.canceled=cancelled
	root.push_input(e,true)

func _press(control: Control) -> void:
	var p: Vector2=control.get_global_transform_with_canvas()*(control.size*.5)
	var e:=InputEventMouseButton.new()
	e.position=p
	e.global_position=p
	e.button_index=MOUSE_BUTTON_LEFT
	e.pressed=true
	root.push_input(e,true)
	e.pressed=false
	root.push_input(e,true)

func _settle(frames: int) -> void:
	for _i in range(frames):
		await RenderingServer.frame_post_draw

func _snapshot(stem: String) -> void:
	await _settle(3)
	if not output.is_empty():
		root.get_texture().get_image().save_png(output.path_join(stem+".png"))

func _expect(condition: bool, description: String) -> void:
	if not condition:
		failures+=1
		printerr(description)
